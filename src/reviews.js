import { supabase } from './supabase.js';
import { shopifyGraphQL } from './shopify.js';
import { sendReviewRequestEmail } from './email.js';
import { log } from './logger.js';

export const REVIEW_DELAY_DAYS = Number(process.env.REVIEW_DELAY_DAYS ?? 3);
const SHOWN_REVIEWS = 10;

export class ReviewError extends Error {}

/* ---------- Förfrågningar ---------- */

/**
 * Licenser som har laddats ner, är äldre än väntetiden,
 * inte fått någon förfrågan och inte redan recenserats.
 */
export async function findEligibleLicenses({ ignoreDelay = false } = {}) {
  let query = supabase
    .from('licenses')
    .select('*')
    .gt('download_count', 0)
    .is('review_requested_at', null)
    .not('customer_email', 'is', null)
    .order('created_at');

  if (!ignoreDelay) {
    const cutoff = new Date(Date.now() - REVIEW_DELAY_DAYS * 24 * 60 * 60 * 1000);
    query = query.lte('created_at', cutoff.toISOString());
  }

  const { data: licenses, error } = await query;
  if (error) throw error;
  if (!licenses.length) return [];

  const { data: reviewed, error: reviewError } = await supabase
    .from('reviews')
    .select('license_key')
    .in('license_key', licenses.map((license) => license.license_key));

  if (reviewError) throw reviewError;

  const done = new Set(reviewed.map((review) => review.license_key));
  return licenses.filter((license) => !done.has(license.license_key));
}

/**
 * Skickar ett mejl per order med en knapp per mönster.
 */
export async function runReviewRequests({ ignoreDelay = false, trigger = 'manuell' } = {}) {
  const licenses = await findEligibleLicenses({ ignoreDelay });

  const byOrder = new Map();
  for (const license of licenses) {
    if (!byOrder.has(license.order_id)) byOrder.set(license.order_id, []);
    byOrder.get(license.order_id).push(license);
  }

  let sent = 0;
  let failed = 0;

  for (const [orderId, group] of byOrder) {
    const to = group[0].customer_email;
    const base = {
      source: 'review',
      targetType: 'order',
      targetId: `gid://shopify/Order/${orderId}`,
      targetTitle: group[0].order_name,
    };

    try {
      const emailId = await sendReviewRequestEmail({ to, orderName: group[0].order_name, licenses: group });

      const { error } = await supabase
        .from('licenses')
        .update({ review_requested_at: new Date().toISOString() })
        .in('id', group.map((license) => license.id));

      if (error) throw error;

      await log({
        ...base,
        action: 'review.requested',
        message: `Recensionsförfrågan skickad till ${to} (${group.length} mönster)`,
        after: { to, resendId: emailId, products: group.map((license) => license.product_title) },
      });
      sent++;
    } catch (error) {
      await log({ ...base, action: 'review.request_failed', status: 'error', message: error.message });
      failed++;
    }
  }

  await log({
    source: 'review',
    action: 'review.requests_run',
    status: failed ? 'error' : 'info',
    message: `${trigger}: ${sent} mejl skickade, ${failed} fel (${licenses.length} licenser)`,
    after: { sent, failed, licenses: licenses.length, ignoreDelay, trigger },
  });

  return { sent, failed, licenses: licenses.length };
}

/* ---------- Kundens recension ---------- */

export async function getLicenseWithReview(licenseKey) {
  const { data: license, error } = await supabase
    .from('licenses')
    .select('*')
    .eq('license_key', licenseKey)
    .maybeSingle();

  if (error) throw error;
  if (!license) return { license: null, review: null };

  const { data: review, error: reviewError } = await supabase
    .from('reviews')
    .select('*')
    .eq('license_key', licenseKey)
    .maybeSingle();

  if (reviewError) throw reviewError;
  return { license, review };
}

export function parseReviewInput(body) {
  const rating = Number(body.rating);
  const title = String(body.title ?? '').trim();
  const text = String(body.body ?? '').trim();
  const author = String(body.author_name ?? '').trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ReviewError('Välj ett betyg mellan 1 och 5 stjärnor.');
  if (title.length > 100) throw new ReviewError('Rubriken får vara högst 100 tecken.');
  if (text.length < 10) throw new ReviewError('Skriv minst några ord i recensionen.');
  if (text.length > 2000) throw new ReviewError('Recensionen får vara högst 2000 tecken.');
  if (!author || author.length > 50) throw new ReviewError('Ange ett namn på högst 50 tecken.');

  return { rating, title: title || null, body: text, author_name: author };
}

export async function createReview(license, input) {
  const { data: review, error } = await supabase
    .from('reviews')
    .insert({
      license_key: license.license_key,
      order_id: license.order_id,
      product_id: license.product_id,
      product_title: license.product_title,
      variant_title: license.variant_title,
      ...input,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new ReviewError('Du har redan recenserat det här mönstret.');
    throw error;
  }

  await log({
    source: 'review',
    action: 'review.submitted',
    status: 'info',
    targetType: 'product',
    targetId: license.product_id ? `gid://shopify/Product/${license.product_id}` : null,
    targetTitle: license.product_title,
    message: `${'★'.repeat(input.rating)} från ${input.author_name} – väntar på granskning`,
    after: { reviewId: review.id, rating: input.rating, title: input.title, order: license.order_name },
  });

  return review;
}

/* ---------- Granskning ---------- */

export async function listReviews(status) {
  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('status', status)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) throw error;
  return data;
}

export async function countReviewsByStatus() {
  const counts = {};
  for (const status of ['pending', 'approved', 'rejected']) {
    const { count, error } = await supabase
      .from('reviews')
      .select('*', { count: 'exact', head: true })
      .eq('status', status);
    if (error) throw error;
    counts[status] = count ?? 0;
  }
  return counts;
}

export async function moderateReview(id, status) {
  const { data: review, error } = await supabase.from('reviews').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!review) throw new ReviewError('Recensionen finns inte.');

  const { error: updateError } = await supabase
    .from('reviews')
    .update({ status, moderated_at: new Date().toISOString() })
    .eq('id', id);

  if (updateError) throw updateError;

  await log({
    source: 'review',
    action: status === 'approved' ? 'review.approved' : 'review.rejected',
    targetType: 'product',
    targetId: review.product_id ? `gid://shopify/Product/${review.product_id}` : null,
    targetTitle: review.product_title,
    message: `${'★'.repeat(review.rating)} från ${review.author_name}`,
    before: { status: review.status },
    after: { status },
  });

  await syncProductReviews(review.product_id, review.product_title);
}

/* ---------- Synk till Shopify ---------- */

/**
 * Räknar snittbetyg för ett mönster och sparar det som metafält:
 * reviews.rating, reviews.rating_count och custom.reviews (de senaste recensionerna).
 */
export async function syncProductReviews(productId, productTitle) {
  if (!productId) return;

  const ownerId = `gid://shopify/Product/${productId}`;

  const { data: approved, error } = await supabase
    .from('reviews')
    .select('rating, title, body, author_name, variant_title, created_at')
    .eq('product_id', productId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false });

  if (error) throw error;

  const count = approved.length;
  const average = count ? approved.reduce((sum, review) => sum + review.rating, 0) / count : 0;

  const shown = approved.slice(0, SHOWN_REVIEWS).map((review) => ({
    rating: review.rating,
    title: review.title,
    body: review.body,
    author: review.author_name,
    license: review.variant_title,
    date: review.created_at.slice(0, 10),
  }));

  const metafields = [
    { ownerId, namespace: 'reviews', key: 'rating_count', type: 'number_integer', value: String(count) },
    { ownerId, namespace: 'custom', key: 'reviews', type: 'json', value: JSON.stringify(shown) },
  ];

  if (count > 0) {
    metafields.push({
      ownerId,
      namespace: 'reviews',
      key: 'rating',
      type: 'rating',
      value: JSON.stringify({ value: average.toFixed(1), scale_min: '1.0', scale_max: '5.0' }),
    });
  }

  const data = await shopifyGraphQL(
    `mutation SyncReviews($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields { key }
        userErrors { field message }
      }
    }`,
    { metafields }
  );

  if (data.metafieldsSet.userErrors.length) {
    throw new Error(data.metafieldsSet.userErrors.map((e) => e.message).join(', '));
  }

  // Inga godkända recensioner kvar – ta bort snittbetyget
  if (count === 0) {
    await shopifyGraphQL(
      `mutation DeleteRating($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) {
          userErrors { field message }
        }
      }`,
      { metafields: [{ ownerId, namespace: 'reviews', key: 'rating' }] }
    );
  }

  await log({
    source: 'review',
    action: 'product.reviews_synced',
    targetType: 'product',
    targetId: ownerId,
    targetTitle: productTitle,
    message: count ? `Snittbetyg ${average.toFixed(1)} av 5 (${count} recensioner)` : 'Inga godkända recensioner',
    after: { rating: count ? Number(average.toFixed(1)) : null, rating_count: count, shown: shown.length },
  });
}