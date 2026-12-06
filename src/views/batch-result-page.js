import { layout, escapeHtml, swatches } from './layout.js';

const STATUS_LABELS = { success: 'Lyckades', skipped: 'Hoppades över', error: 'Fel' };

function renderResult(result) {
  if (result.status !== 'success') return escapeHtml(result.message ?? '');

  const before = result.beforeColors?.length
    ? swatches(result.beforeColors)
    : escapeHtml(result.beforeText ?? '');

  const after = result.preview?.length
    ? `${swatches(result.preview)} <span class="muted">${escapeHtml(result.message ?? '')}</span>`
    : `<strong>${escapeHtml(result.afterText ?? '')}</strong>`;

  return before ? `${before} → ${after}` : after;
}

export function renderBatchResultPage({ batchId, action, results, summary }) {
  const rows = results
    .map(
      (result) => `
      <tr class="status-${result.status}">
        <td>${result.product.imageUrl ? `<img class="thumb" src="${escapeHtml(result.product.imageUrl)}" alt="">` : ''}</td>
        <td><strong>${escapeHtml(result.product.title)}</strong></td>
        <td><span class="badge badge-${result.status}">${STATUS_LABELS[result.status]}</span></td>
        <td>${renderResult(result)}</td>
      </tr>`
    )
    .join('');

  const body = `
    <h1>Batch klar</h1>
    <p><strong>${escapeHtml(action.label)}</strong> · batch <code>${batchId}</code></p>

    <div class="summary">
      <span class="badge badge-success">${summary.success} lyckades</span>
      <span class="badge badge-skipped">${summary.skipped} hoppades över</span>
      <span class="badge badge-error">${summary.error} fel</span>
    </div>

    <table>
      <thead>
        <tr><th>Bild</th><th>Mönster</th><th>Status</th><th>Resultat</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <p style="margin-top: 1.5rem; display: flex; gap: 0.75rem;">
      <a class="button" href="/logs?batch=${batchId}">Se batchen i loggen</a>
      <a class="button button-secondary" href="/batch">Ny batch</a>
    </p>
  `;

  return layout({ title: 'Batch klar', active: 'batch', body });
}