import express, { Router } from 'express';
import { verifyShopifyWebhook } from '../webhooks/verify.js';
import { getProduct, setProductPalette } from '../products.js';
import { extractPalette } from '../palette.js';
import { log } from '../logger.js';

const router = Router();

/**
 * products/create och products/update
 * Räknar fram paletten automatiskt när ett mönster får en ny bild.
 *
 * Jämförelsen med custom.palette_source gör att:
 *  - samma bild aldrig räknas om (t.ex. när bara pris eller titel ändras)
 *  - appens egen metafältsändring inte startar en oändlig loop
 */
router.post('/webhooks/products', express.raw({ type: 'application/json' }), async (req, res) => {
  if (!verifyShopifyWebhook(req.body, req.get('X-Shopify-Hmac-Sha256'))) {
    await log({
      source: 'webhook',
      action: 'webhook.rejected',
      status: 'error',
      message: 'Ogiltig HMAC-signatur på produktwebhook',
    });
    return res.status(401).send('Ogiltig signatur');
  }

  const topic = req.get('X-Shopify-Topic');
  const payload = JSON.parse(req.body.toString('utf8'));
  const productId = payload.admin_graphql_api_id;
  const isNew = topic === 'products/create';

  const base = {
    source: 'webhook',
    targetType: 'product',
    targetId: productId,
    targetTitle: payload.title,
  };

  try {
    const product = await getProduct(productId);
    if (!product) return res.status(200).send('Produkten finns inte');

    // Ingen bild (än) – Shopify skickar products/update när bilden är klar
    if (!product.imageUrl || !product.mediaId) {
      if (isNew) {
        await log({
          ...base,
          action: 'palette.auto_skipped',
          status: 'info',
          message: 'Nytt mönster utan färdig bild – paletten räknas fram när bilden är klar',
        });
      }
      return res.status(200).send('Ingen bild');
    }

    // Samma bild som förra gången – inget att göra
    if (product.paletteSource === product.mediaId && product.palette.length) {
      return res.status(200).send('Oförändrad bild');
    }

    const result = await extractPalette(product.imageUrl);
    await setProductPalette(productId, result, product.mediaId);

    await log({
      ...base,
      action: 'palette.auto_extracted',
      message: `${isNew ? 'Nytt mönster' : 'Ny bild'} · ${result.colors.length} färger · ${result.families.join(', ')}`,
      before: {
        palette: product.palette,
        dominant_color: product.dominant,
        color_families: product.families,
      },
      after: {
        palette: result.colors.map((c) => c.hex),
        dominant_color: result.dominant,
        color_families: result.families,
        shares: result.colors.map((c) => `${c.hex} ${Math.round(c.share * 100)} %`),
      },
    });

    res.status(200).send('OK');
  } catch (error) {
    await log({ ...base, action: 'palette.auto_failed', status: 'error', message: error.message });
    res.status(500).send('Fel vid palettberäkning');
  }
});

export default router;