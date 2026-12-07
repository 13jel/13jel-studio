import express, { Router } from 'express';
import { verifyShopifyWebhook } from '../webhooks/verify.js';
import { createLicensesForOrder, markLicensesEmailed } from '../licenses.js';
import { setOrderLicenses, addOrderTags, fulfillOrder } from '../shopify-orders.js';
import { downloadUrl } from '../downloads.js';
import { sendLicenseEmail } from '../email.js';
import { log } from '../logger.js';

const router = Router();

/**
 * orders/paid
 * Betald order → licenser → metafält → tagg → levererad → mejl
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
  const customerEmail = order.email || order.contact_email;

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
      download_url: downloadUrl(license.license_key),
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

    // 6. Mejl till kunden (bara en gång per order)
    const alreadySent = licenses.length > 0 && licenses.every((license) => license.email_sent_at);

    if (!customerEmail) {
      await log({ ...base, action: 'email.skipped', status: 'info', message: 'Ordern saknar e-postadress' });
    } else if (alreadySent) {
      await log({ ...base, action: 'email.skipped', status: 'info', message: 'Licensmejlet är redan skickat' });
    } else {
      try {
        const emailId = await sendLicenseEmail({ order, licenses, to: customerEmail });
        await markLicensesEmailed(licenses.map((license) => license.id));
        await log({
          ...base,
          action: 'email.sent',
          message: `Licensmejl skickat till ${customerEmail}`,
          after: { to: customerEmail, resendId: emailId, licenses: licenses.length },
        });
      } catch (emailError) {
        // Ett misslyckat mejl ska inte göra om hela ordern – det loggas och kan följas upp
        await log({ ...base, action: 'email.failed', status: 'error', message: emailError.message });
      }
    }

    res.status(200).send('OK');
  } catch (error) {
    await log({ ...base, action: 'webhook.failed', status: 'error', message: error.message });
    // 500 gör att Shopify försöker igen senare. Inga dubbletter skapas tack vare upsert.
    res.status(500).send('Fel vid hantering av order');
  }
});

export default router;