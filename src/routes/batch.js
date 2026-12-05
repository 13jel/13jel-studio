import { Router } from 'express';
import { actions, getAction } from '../batch/actions.js';
import { runBatch } from '../batch/run.js';
import { listProducts } from '../products.js';
import { renderBatchPage } from '../views/batch-page.js';
import { renderBatchResultPage } from '../views/batch-result-page.js';

const router = Router();

router.get('/batch', async (req, res, next) => {
  try {
    const products = await listProducts();
    res.send(renderBatchPage({ products, actions }));
  } catch (error) {
    next(error);
  }
});

router.post('/batch/run', async (req, res, next) => {
  try {
    const action = getAction(req.body.action);
    let productIds = req.body.products ?? [];
    if (!Array.isArray(productIds)) productIds = [productIds];

    if (!action || productIds.length === 0) {
      const products = await listProducts();
      return res.status(400).send(
        renderBatchPage({ products, actions, error: 'Välj minst ett mönster och en åtgärd.' })
      );
    }

    const result = await runBatch({
      actionId: action.id,
      productIds,
      params: action.parseParams(req.body),
    });

    res.send(renderBatchResultPage(result));
  } catch (error) {
    next(error);
  }
});

export default router;