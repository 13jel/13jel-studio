import { randomUUID } from 'node:crypto';
import { getAction } from './actions.js';
import { listProducts } from '../products.js';
import { log } from '../logger.js';

/**
 * Kör en åtgärd på flera produkter.
 * Varje produkt loggas för sig med före/efter, och hela körningen
 * delar ett batch-ID så att den kan granskas i /logs?batch=…
 */
export async function runBatch({ actionId, productIds, params }) {
  const action = getAction(actionId);
  if (!action) throw new Error(`Okänd åtgärd: ${actionId}`);

  const batchId = randomUUID();
  const allProducts = await listProducts();
  const selected = allProducts.filter((product) => productIds.includes(product.id));

  await log({
    source: 'batch',
    action: 'batch.started',
    status: 'info',
    batchId,
    message: `${action.label} på ${selected.length} mönster`,
    after: { action: actionId, params, productIds },
  });

  const results = [];

  for (const product of selected) {
    const base = {
      source: 'batch',
      batchId,
      targetType: 'product',
      targetId: product.id,
      targetTitle: product.title,
    };

    try {
      const result = await action.apply(product, params);

      if (result.skipped) {
        await log({ ...base, action: `${action.logAction}.skipped`, status: 'info', message: result.message });
        results.push({ product, status: 'skipped', message: result.message });
        continue;
      }

      await log({
        ...base,
        action: action.logAction,
        before: result.before,
        after: result.after,
        message: result.message,
      });
      results.push({ product, status: 'success', ...result });
    } catch (error) {
      await log({ ...base, action: `${action.logAction}.failed`, status: 'error', message: error.message });
      results.push({ product, status: 'error', message: error.message });
    }
  }

  const summary = {
    success: results.filter((r) => r.status === 'success').length,
    skipped: results.filter((r) => r.status === 'skipped').length,
    error: results.filter((r) => r.status === 'error').length,
  };

  await log({
    source: 'batch',
    action: 'batch.finished',
    status: summary.error ? 'error' : 'success',
    batchId,
    message: `Klar: ${summary.success} lyckades, ${summary.skipped} hoppades över, ${summary.error} fel`,
    after: summary,
  });

  return { batchId, action, results, summary };
}