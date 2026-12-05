import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Kontrollerar att en webhook verkligen kommer från Shopify.
 * Shopify signerar råa request-bodyn med appens client secret.
 *
 * @param {Buffer} rawBody     Den oförändrade bodyn
 * @param {string} hmacHeader  X-Shopify-Hmac-Sha256
 */
export function verifyShopifyWebhook(rawBody, hmacHeader) {
  if (!rawBody || !hmacHeader) return false;

  const digest = createHmac('sha256', process.env.SHOPIFY_CLIENT_SECRET)
    .update(rawBody)
    .digest('base64');

  const expected = Buffer.from(digest);
  const received = Buffer.from(hmacHeader);

  return expected.length === received.length && timingSafeEqual(expected, received);
}