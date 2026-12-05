import { supabase } from './supabase.js';

export const PAGE_SIZE = 50;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sparar en loggrad. Kastar aldrig fel – ett misslyckat loggande
 * får inte stoppa det appen håller på med.
 *
 * @param {object} entry
 * @param {'webhook'|'batch'|'palette'|'system'} entry.source
 * @param {string} entry.action        t.ex. 'license.created'
 * @param {'success'|'error'|'info'} [entry.status]
 * @param {string} [entry.targetType]  product | variant | order
 * @param {string|number} [entry.targetId]
 * @param {string} [entry.targetTitle]
 * @param {string} [entry.batchId]
 * @param {object} [entry.before]
 * @param {object} [entry.after]
 * @param {string} [entry.message]
 */
export async function log(entry) {
  const row = {
    source: entry.source ?? 'system',
    action: entry.action,
    status: entry.status ?? 'success',
    target_type: entry.targetType ?? null,
    target_id: entry.targetId != null ? String(entry.targetId) : null,
    target_title: entry.targetTitle ?? null,
    batch_id: entry.batchId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    message: entry.message ?? null,
  };

  console.log(
    `[${row.status}] ${row.source}/${row.action}`,
    row.target_title ?? '',
    row.message ?? ''
  );

  try {
    const { error } = await supabase.from('logs').insert(row);
    if (error) console.error('[logger] Kunde inte spara logg:', error.message);
  } catch (error) {
    console.error('[logger] Kunde inte spara logg:', error.message);
  }
}

/**
 * Hämtar loggar med filter och sidnumrering.
 */
export async function getLogs({ source = '', status = '', q = '', batchId = '', page = 1 } = {}) {
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = supabase
    .from('logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to);

  if (source) query = query.eq('source', source);
  if (status) query = query.eq('status', status);
  if (batchId && UUID_PATTERN.test(batchId)) query = query.eq('batch_id', batchId);

  if (q) {
    // Ta bort tecken som har särskild betydelse i Supabase or-filter
    const term = q.replace(/[,()%*]/g, ' ').trim();
    if (term) {
      query = query.or(
        [
          `action.ilike.%${term}%`,
          `target_title.ilike.%${term}%`,
          `target_id.ilike.%${term}%`,
          `message.ilike.%${term}%`,
        ].join(',')
      );
    }
  }

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    logs: data,
    count: count ?? 0,
    page,
    pages: Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE)),
  };
}