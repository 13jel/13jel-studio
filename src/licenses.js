import { randomBytes } from 'node:crypto';
import { supabase } from './supabase.js';

// Inga lättförväxlade tecken (0/O, 1/I)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const LICENSE_KEY_PATTERN = /^13JEL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

/**
 * Skapar en nyckel i formatet 13JEL-XXXX-XXXX-XXXX
 */
export function generateLicenseKey() {
  const chars = [...randomBytes(12)].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
  return `13JEL-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/**
 * Skapar en licens per orderrad. Om webhooken skickas igen skapas inga
 * dubbletter – befintliga licenser behålls (unik på order + orderrad).
 *
 * @returns {{ licenses: object[], created: object[] }}
 */
export async function createLicensesForOrder(order) {
  const rows = order.line_items.map((item) => ({
    license_key: generateLicenseKey(),
    order_id: String(order.id),
    order_name: order.name,
    line_item_id: String(item.id),
    product_id: item.product_id ? String(item.product_id) : null,
    product_title: item.title,
    variant_title: item.variant_title,
    sku: item.sku,
    customer_email: order.email ?? order.contact_email ?? null,
  }));

  const { error: insertError } = await supabase
    .from('licenses')
    .upsert(rows, { onConflict: 'order_id,line_item_id', ignoreDuplicates: true });

  if (insertError) throw insertError;

  const { data: licenses, error: selectError } = await supabase
    .from('licenses')
    .select('*')
    .eq('order_id', String(order.id))
    .order('id');

  if (selectError) throw selectError;

  const newKeys = new Set(rows.map((row) => row.license_key));
  const created = licenses.filter((license) => newKeys.has(license.license_key));

  return { licenses, created };
}

/**
 * Markerar att licensmejlet är skickat, så att det inte skickas igen.
 */
export async function markLicensesEmailed(licenseIds) {
  const { error } = await supabase
    .from('licenses')
    .update({ email_sent_at: new Date().toISOString() })
    .in('id', licenseIds);

  if (error) throw error;
}