import { supabase } from './supabase.js';

export const DOWNLOAD_DAYS = Number(process.env.DOWNLOAD_DAYS ?? 30);
export const DOWNLOAD_LIMIT = Number(process.env.DOWNLOAD_LIMIT ?? 5);
const BUCKET = process.env.STORAGE_BUCKET ?? 'patterns';
const SIGNED_URL_SECONDS = 60;

/**
 * Publik nedladdningslänk för en licens.
 */
export function downloadUrl(licenseKey) {
  return `${process.env.APP_URL}/download/${licenseKey}`;
}

/**
 * 13JEL-001-K → 13JEL-001.png
 * Alla licenser för samma mönster delar fil.
 */
export function fileForSku(sku) {
  if (!sku) return null;
  const base = sku.replace(/-(P|K|U)$/i, '');
  return `${base}.png`;
}

function slugify(text = 'monster') {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function licenseExpiresAt(license) {
  return new Date(new Date(license.created_at).getTime() + DOWNLOAD_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Skapar en tillfällig länk (60 s) direkt till filen i Supabase Storage.
 */
export async function createSignedFileUrl(license) {
  const path = fileForSku(license.sku);
  if (!path) throw new Error('Licensen saknar SKU – vet inte vilken fil som ska laddas ner');

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS, {
      download: `${slugify(license.product_title)}-13jel.png`,
    });

  if (error) throw new Error(`Kunde inte skapa nedladdningslänk för ${path}: ${error.message}`);
  return { url: data.signedUrl, path };
}

export async function registerDownload(license) {
  const { error } = await supabase
    .from('licenses')
    .update({
      download_count: license.download_count + 1,
      last_downloaded_at: new Date().toISOString(),
    })
    .eq('id', license.id);

  if (error) throw error;
}