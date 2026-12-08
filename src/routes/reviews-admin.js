import { Router } from 'express';
import {
  listReviews,
  countReviewsByStatus,
  moderateReview,
  findEligibleLicenses,
  runReviewRequests,
} from '../reviews.js';
import { renderReviewsPage } from '../views/reviews-page.js';

const router = Router();
const STATUSES = ['pending', 'approved', 'rejected'];

router.get('/reviews', async (req, res, next) => {
  try {
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'pending';

    const [reviews, counts, withDelay, withoutDelay] = await Promise.all([
      listReviews(status),
      countReviewsByStatus(),
      findEligibleLicenses(),
      findEligibleLicenses({ ignoreDelay: true }),
    ]);

    res.send(
      renderReviewsPage({
        status,
        reviews,
        counts,
        eligible: { withDelay: withDelay.length, withoutDelay: withoutDelay.length },
        notice: String(req.query.notice ?? ''),
      })
    );
  } catch (error) {
    next(error);
  }
});

router.post('/reviews/:id/approve', async (req, res, next) => {
  try {
    await moderateReview(Number(req.params.id), 'approved');
    res.redirect(303, '/reviews?status=pending&notice=' + encodeURIComponent('Recensionen är godkänd och synkad till butiken.'));
  } catch (error) {
    next(error);
  }
});

router.post('/reviews/:id/reject', async (req, res, next) => {
  try {
    await moderateReview(Number(req.params.id), 'rejected');
    res.redirect(303, '/reviews?status=pending&notice=' + encodeURIComponent('Recensionen är avvisad.'));
  } catch (error) {
    next(error);
  }
});

router.post('/reviews/send-requests', async (req, res, next) => {
  try {
    const result = await runReviewRequests({
      ignoreDelay: req.body.ignore_delay === '1',
      trigger: 'manuell',
    });
    const notice = `${result.sent} förfrågningar skickade, ${result.failed} fel.`;
    res.redirect(303, '/reviews?notice=' + encodeURIComponent(notice));
  } catch (error) {
    next(error);
  }
});

export default router;