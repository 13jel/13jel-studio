import { supabase } from './supabase.js';
import { shopifyGraphQL } from './shopify.js';

export const PERIODS = {
  7: 'Senaste 7 dagarna',
  30: 'Senaste 30 dagarna',
  90: 'Senaste 90 dagarna',
  all: 'Allt',
};

const LICENSE_TYPES = ['Personlig', 'Kommersiell', 'Utökad'];
const NOT_DOWNLOADED_AFTER_HOURS = 48;

function sinceDate(period) {
  if (period === 'all') return null;
  return new Date(Date.now() - Number(period) * 24 * 60 * 60 * 1000);
}

/* ---------- Hämta data ---------- */

async function fetchLicenses(since) {
  let query = supabase
    .from('licenses')
    .select('order_id, order_name, license_key, product_title, variant_title, download_count, created_at');

  if (since) query = query.gte('created_at', since.toISOString());

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function fetchRecentErrors(since) {
  let query = supabase
    .from('logs')
    .select('created_at, source, action, target_title, message, batch_id')
    .eq('status', 'error')
    .order('created_at', { ascending: false })
    .limit(10);

  if (since) query = query.gte('created_at', since.toISOString());

  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function countBatches(since) {
  let query = supabase
    .from('logs')
    .select('*', { count: 'exact', head: true })
    .eq('action', 'batch.started');

  if (since) query = query.gte('created_at', since.toISOString());

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

async function fetchPaidOrders(since) {
  const search = ['financial_status:paid', since ? `created_at:>=${since.toISOString().slice(0, 10)}` : null]
    .filter(Boolean)
    .join(' ');

  const orders = [];
  let cursor = null;

  do {
    const data = await shopifyGraphQL(
      `query PaidOrders($cursor: String, $search: String) {
        orders(first: 100, after: $cursor, query: $search, sortKey: CREATED_AT) {
          pageInfo { hasNextPage endCursor }
          nodes {
            id
            name
            totalPriceSet { shopMoney { amount currencyCode } }
            lineItems(first: 50) {
              nodes {
                title
                variantTitle
                quantity
                originalTotalSet { shopMoney { amount } }
              }
            }
          }
        }
      }`,
      { cursor, search }
    );

    orders.push(...data.orders.nodes);
    cursor = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
  } while (cursor);

  return orders;
}

/* ---------- Räkna ---------- */

function topBy(items, keyFn, valueFn, limit = 5) {
  const totals = new Map();
  for (const item of items) {
    const key = keyFn(item);
    totals.set(key, (totals.get(key) ?? 0) + valueFn(item));
  }
  return [...totals.entries()]
    .map(([label, value]) => ({ label, value }))
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

export async function getStats(period = '30') {
  const since = sinceDate(period);

  const [licenses, orders, errors, batches] = await Promise.all([
    fetchLicenses(since),
    fetchPaidOrders(since),
    fetchRecentErrors(since),
    countBatches(since),
  ]);

  const currency = orders[0]?.totalPriceSet.shopMoney.currencyCode ?? 'SEK';
  const revenue = orders.reduce((sum, order) => sum + Number(order.totalPriceSet.shopMoney.amount), 0);
  const lineItems = orders.flatMap((order) => order.lineItems.nodes);

  const downloads = licenses.reduce((sum, license) => sum + license.download_count, 0);
  const downloaded = licenses.filter((license) => license.download_count > 0).length;

  const byLicense = LICENSE_TYPES.map((type) => ({
    label: type,
    value: licenses.filter((license) => license.variant_title === type).length,
    revenue: lineItems
      .filter((item) => item.variantTitle === type)
      .reduce((sum, item) => sum + Number(item.originalTotalSet.shopMoney.amount), 0),
  }));

  const cutoff = Date.now() - NOT_DOWNLOADED_AFTER_HOURS * 60 * 60 * 1000;
  const notDownloaded = licenses
    .filter((license) => license.download_count === 0 && new Date(license.created_at).getTime() < cutoff)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

  return {
    period,
    currency,
    totals: {
      orders: orders.length,
      revenue,
      licenses: licenses.length,
      downloads,
      downloadedShare: licenses.length ? downloaded / licenses.length : 0,
      batches,
    },
    byLicense,
    topSold: topBy(licenses, (l) => l.product_title, () => 1),
    topDownloaded: topBy(licenses, (l) => l.product_title, (l) => l.download_count),
    notDownloaded,
    errors,
  };
}