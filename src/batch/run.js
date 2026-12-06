import { randomUUID } from 'node:crypto';
import { listProducts } from '../products.js';
import { log } from '../logger.js';

async function selectedProducts(productIds) {
  const all = await listProducts();
  return all.filter((product) => productIds.includes(product.id));
}

/**
 * Förhandsgranskning – räknar ut ändringarna utan att spara något.
 */
export async function planBatch({ action, productIds, params, context }) {
  const products = await selectedProducts(productIds);
  return products.map((product) => ({
    product,
    plan: action.plan(product, params, context),
  }));
}

/**
 * Kör en åtgärd på flera produkter.
 * Planen räknas om med färsk data precis innan körning.
 * Varje produkt loggas med före/efter och alla rader delar samma batch-ID.
 */
export async function runBatch({ action, productIds, params, context }) {
  const batchId = randomUUID();
  const products = await selectedProducts(productIds);

  await log({
    source: 'batch',
    action: 'batch.started',
    status: 'info',
    batchId,
    message: `${action.label} på ${products.length} mönster`,
    after: { action: action.id, params, productIds },
  });

  const results = [];

  for (const product of products) {
    const base = {
      source: 'batch',
      batchId,
      targetType: 'product',
      targetId: product.id,
      targetTitle: product.title,
    };

    try {
      const plan = action.plan(product, params, context);

      if (plan.skip) {
        await log({ ...base, action: `${action.logAction}.skipped`, status: 'info', message: plan.skip });
        results.push({ product, status: 'skipped', message: plan.skip });
        continue;
      }

      const outcome = await action.execute(product, plan, params, context);
      const after = outcome.after ?? plan.after;

      await log({
        ...base,
        action: action.logAction,
        before: plan.before,
        after,
        message: outcome.message,
      });

      results.push({
        product,
        status: 'success',
        message: outcome.message,
        beforeText: plan.beforeText,
        beforeColors: plan.beforeColors,
        afterText: outcome.message,
        preview: outcome.preview,
      });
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