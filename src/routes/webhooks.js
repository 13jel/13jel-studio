import express, { Router } from 'express';
import { verifyShopifyWebhook } from '../webhooks/verify.js';
import { createLicensesForOrder } from '../licenses.js';
import { setOrderLicenses, addOrderTags, fulfillOrder } from '../shopify-orders.js';
import { log } from '../logger.js';

const router = Router();

/**
 * orders/paid
 * Betald order → licensnycklar → metafält → tagg → levererad
 *
 * express.raw behövs eftersom HMAC räknas på den råa bodyn.
 */
router.post('/webhooks/orders-paid', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!verifyShopifyWebhook(req.body, req.get('X-Shopify-Hmac-Sha256'))) {
    await log({
      source: 'webhook',
      action: 'webhook.rejected',
      status: 'error',
      message: 'Ogiltig HMAC-signatur – anropet kom inte från Shopify',
    });
    return res.status(401).send('Ogiltig signatur');
  }

  const order = JSON.parse(req.body.toString('utf8'));
  const orderGid = order.admin_graphql_api_id;

  const base = {
    source: 'webhook',
    targetType: 'order',
    targetId: orderGid,
    targetTitle: order.name,
  };

  try {
    // 1. Mottagen
    const consent =
      order.note_attributes?.find((a) => a.name === 'Samtycke digital leverans')?.value === 'Ja';

    await log({
      ...base,
      action: 'webhook.orders_paid',
      status: 'info',
      message: `Betald order mottagen med ${order.line_items.length} rad(er). Samtycke till digital leverans: ${consent ? 'ja' : 'saknas'}`,
      after: {
        webhookId: req.get('X-Shopify-Webhook-Id'),
        total: order.total_price,
        currency: order.currency,
        consent,
      },
    });

    // 2. Licenser
    const { licenses, created } = await createLicensesForOrder(order);

    for (const license of created) {
      await log({
        ...base,
        action: 'license.created',
        message: `${license.product_title} – ${license.variant_title}`,
        after: { license_key: license.license_key, sku: license.sku },
      });
    }

    if (created.length === 0) {
      await log({
        ...base,
        action: 'license.exists',
        status: 'info',
        message: 'Licenserna fanns redan – webhooken har skickats igen',
      });
    }

    // 3. Metafält på ordern
    const metafieldValue = licenses.map((license) => ({
      key: license.license_key,
      product: license.product_title,
      license: license.variant_title,
      sku: license.sku,
    }));

    await setOrderLicenses(orderGid, metafieldValue);
    await log({
      ...base,
      action: 'order.metafield_set',
      message: `${licenses.length} licens(er) sparade i custom.licenses`,
      after: { 'custom.licenses': metafieldValue },
    });

    // 4. Tagg
    await addOrderTags(orderGid, ['licens-skapad']);
    await log({ ...base, action: 'order.tagged', message: 'Taggen licens-skapad tillagd' });

    // 5. Leverans
    const fulfilled = await fulfillOrder(orderGid);
    await log({
      ...base,
      action: fulfilled.length ? 'order.fulfilled' : 'order.fulfill_skipped',
      status: fulfilled.length ? 'success' : 'info',
      message: fulfilled.length
        ? `${fulfilled.length} leveransorder markerade som levererade`
        : 'Inga öppna leveransordrar – ordern var redan levererad',
    });

    res.status(200).send('OK');
  } catch (error) {
    await log({ ...base, action: 'webhook.failed', status: 'error', message: error.message });
    // 500 gör att Shopify försöker igen senare. Inga dubbletter skapas tack vare upsert.
    res.status(500).send('Fel vid hantering av order');
  }
});

export default router;