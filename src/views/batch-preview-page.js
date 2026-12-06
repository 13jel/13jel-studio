import { layout, escapeHtml, swatches } from './layout.js';

function renderBefore(plan) {
  if (plan.beforeColors?.length) return swatches(plan.beforeColors);
  return escapeHtml(plan.beforeText ?? '');
}

function renderRow({ product, plan }) {
  const skipped = Boolean(plan.skip);

  return `
    <tr ${skipped ? 'style="opacity: 0.55;"' : ''}>
      <td>${product.imageUrl ? `<img class="thumb" src="${escapeHtml(product.imageUrl)}" alt="">` : ''}</td>
      <td><strong>${escapeHtml(product.title)}</strong></td>
      <td>
        <span class="badge ${skipped ? 'badge-skipped' : 'badge-success'}">
          ${skipped ? 'Hoppas över' : 'Ändras'}
        </span>
      </td>
      <td>${skipped ? '' : renderBefore(plan)}</td>
      <td>${skipped ? '' : '→'}</td>
      <td>${skipped ? escapeHtml(plan.skip) : `<strong>${escapeHtml(plan.afterText ?? '')}</strong>`}</td>
    </tr>`;
}

export function renderBatchPreviewPage({ action, plans, payload }) {
  const changeCount = plans.filter(({ plan }) => !plan.skip).length;
  const skipCount = plans.length - changeCount;

  const body = `
    <h1>Förhandsgranska</h1>
    <p><strong>${escapeHtml(action.label)}</strong> · inget har sparats än</p>

    <div class="summary">
      <span class="badge badge-success">${changeCount} ändras</span>
      <span class="badge badge-skipped">${skipCount} hoppas över</span>
    </div>

    <table>
      <thead>
        <tr><th>Bild</th><th>Mönster</th><th></th><th>Före</th><th></th><th>Efter</th></tr>
      </thead>
      <tbody>${plans.map(renderRow).join('')}</tbody>
    </table>

    <form method="post" action="/batch/run" style="margin-top: 1.5rem; display: flex; gap: 0.75rem;">
      <input type="hidden" name="payload" value="${escapeHtml(JSON.stringify(payload))}">
      <button type="submit" ${changeCount === 0 ? 'disabled' : ''}>
        Bekräfta och kör (${changeCount} mönster)
      </button>
      <button type="button" class="button-secondary" onclick="history.back()">← Tillbaka och ändra</button>
    </form>
  `;

  return layout({ title: 'Förhandsgranska', active: 'batch', body });
}