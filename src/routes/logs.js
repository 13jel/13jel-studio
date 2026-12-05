import { Router } from 'express';
import { getLogs, log } from '../logger.js';
import { renderLogsPage } from '../views/logs-page.js';

const router = Router();

function readFilters(query) {
  return {
    source: String(query.source ?? ''),
    status: String(query.status ?? ''),
    q: String(query.q ?? '').trim(),
    batchId: String(query.batch ?? ''),
    page: Math.max(1, parseInt(query.page, 10) || 1),
  };
}

// Loggsidan
router.get('/logs', async (req, res, next) => {
  try {
    const filters = readFilters(req.query);
    const result = await getLogs(filters);
    res.send(renderLogsPage({ ...result, filters }));
  } catch (error) {
    next(error);
  }
});

// Samma data som JSON
router.get('/api/logs', async (req, res, next) => {
  try {
    res.json(await getLogs(readFilters(req.query)));
  } catch (error) {
    next(error);
  }
});

// Testknapp på loggsidan
router.post('/logs/test', async (req, res) => {
  await log({
    source: 'system',
    action: 'system.test',
    status: 'info',
    message: 'Testlogg skapad manuellt från /logs',
  });
  res.redirect('/logs');
});

export default router;