import { Router } from 'express';
import { actions, getAction, loadContext, ValidationError } from '../batch/actions.js';
import { planBatch, runBatch } from '../batch/run.js';
import { listProducts } from '../products.js';
import { renderBatchPage } from '../views/batch-page.js';
import { renderBatchPreviewPage } from '../views/batch-preview-page.js';
import { renderBatchResultPage } from '../views/batch-result-page.js';

const router = Router();

async function sendForm(res, error = '', status = 200) {
  const [products, context] = await Promise.all([listProducts(), loadContext()]);
  res.status(status).send(renderBatchPage({ products, actions, context, error }));
}

function readSelection(body) {
  let productIds = body.products ?? [];
  if (!Array.isArray(productIds)) productIds = [productIds];
  return { action: getAction(body.action), productIds };
}

// 1. Välj mönster och åtgärd
router.get('/batch', async (req, res, next) => {
  try {
    await sendForm(res);
  } catch (error) {
    next(error);
  }
});

// 2. Förhandsgranska – inget sparas
router.post('/batch/preview', async (req, res, next) => {
  try {
    const { action, productIds } = readSelection(req.body);
    if (!action || !productIds.length) {
      return sendForm(res, 'Välj minst ett mönster och en åtgärd.', 400);
    }

    const context = await loadContext();

    let params;
    try {
      params = action.parseParams(req.body, context);
    } catch (error) {
      if (error instanceof ValidationError) return sendForm(res, error.message, 400);
      throw error;
    }

    const plans = await planBatch({ action, productIds, params, context });

    res.send(
      renderBatchPreviewPage({
        action,
        plans,
        payload: { actionId: action.id, productIds, params },
      })
    );
  } catch (error) {
    next(error);
  }
});

// 3. Kör
router.post('/batch/run', async (req, res, next) => {
  try {
    const payload = JSON.parse(req.body.payload ?? '{}');
    const action = getAction(payload.actionId);

    if (!action || !Array.isArray(payload.productIds) || !payload.productIds.length) {
      return sendForm(res, 'Batchen kunde inte köras – börja om.', 400);
    }

    const context = await loadContext();
    const result = await runBatch({
      action,
      productIds: payload.productIds,
      params: payload.params,
      context,
    });

    res.send(renderBatchResultPage(result));
  } catch (error) {
    next(error);
  }
});

export default router;