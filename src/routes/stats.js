import { Router } from 'express';
import { getStats, PERIODS } from '../stats.js';
import { renderStatsPage } from '../views/stats-page.js';

const router = Router();

router.get('/stats', async (req, res, next) => {
  try {
    const period = Object.hasOwn(PERIODS, req.query.period) ? req.query.period : '30';
    res.send(renderStatsPage(await getStats(period)));
  } catch (error) {
    next(error);
  }
});

export default router;