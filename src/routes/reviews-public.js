import express, { Router } from 'express';
import { LICENSE_KEY_PATTERN } from '../licenses.js';
import {
  getLicenseWithReview,
  parseReviewInput,
  createReview,
  runReviewRequests,
  ReviewError,
} from '../reviews.js';
import { renderReviewForm, renderReviewThanks, renderReviewMessage } from '../views/review-form-page.js';

const router = Router();

async function loadLicense(req, res) {
  const key = String(req.params.key).toUpperCase();

  if (!LICENSE_KEY_PATTERN.test(key)) {
    res.status(404).send(renderReviewMessage({ title: 'Länken fungerar inte', text: 'Kontrollera att du har kopierat hela länken från mejlet.' }));
    return null;
  }

  const { license, review } = await getLicenseWithReview(key);

  if (!license) {
    res.status(404).send(renderReviewMessage({ title: 'Licensen hittades inte', text: 'Kontrollera att du har kopierat hela länken från mejlet.' }));
    return null;
  }

  if (review) {
    res.send(renderReviewMessage({ title: 'Redan recenserat', text: `Du har redan lämnat en recension av ${license.product_title}. Tack!` }));
    return null;
  }

  return license;
}

// Formuläret
router.get('/review/:key', async (req, res, next) => {
  try {
    const license = await loadLicense(req, res);
    if (license) res.send(renderReviewForm({ license }));
  } catch (error) {
    next(error);
  }
});

// Skicka recension
router.post('/review/:key', express.urlencoded({ extended: false }), async (req, res, next) => {
  try {
    const license = await loadLicense(req, res);
    if (!license) return;

    try {
      const input = parseReviewInput(req.body);
      await createReview(license, input);
      res.send(renderReviewThanks({ license }));
    } catch (error) {
      if (error instanceof ReviewError) {
        return res.status(400).send(renderReviewForm({ license, error: error.message, values: req.body }));
      }
      throw error;
    }
  } catch (error) {
    next(error);
  }
});

// Vercel Cron – skyddas med CRON_SECRET
router.get('/cron/review-requests', async (req, res, next) => {
  try {
    const secret = process.env.CRON_SECRET;
    if (!secret || req.get('Authorization') !== `Bearer ${secret}`) {
      return res.status(401).json({ ok: false });
    }

    const result = await runReviewRequests({ trigger: 'cron' });
    res.json({ ok: true, ...result });
  } catch (error) {
    next(error);
  }
});

export default router;