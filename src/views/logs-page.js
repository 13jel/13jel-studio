import { layout, escapeHtml } from './layout.js';

const SOURCES = ['webhook', 'batch', 'download', 'review', 'system'];
const STATUSES = ['success', 'error', 'info'];
const STATUS_LABELS = { success: 'Lyckades', error: 'Fel', info: 'Info' };

const timeFormat = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'Europe/Stockholm',
});

function queryString(filters, page) {
  const params = new URLSearchParams();
  if (filters.source) params.set('source', filters.source);
  if (filters.status) params.set('status', filters.status);
  if (filters.q) params.set('q', filters.q);
  if (filters.batchId) params.set('batch', filters.batchId);
  if (page > 1) params.set('page', page);
  const query = params.toString();
  return query ? `?${query}` : '';
}

function options(values, selected, labels = {}) {
  return values
    .map(
      (value) =>
        `<option value="${value}" ${value === selected ? 'selected' : ''}>${labels[value] ?? value}</option>`
    )
    .join('');
}

function renderJson(label, value) {
  if (value == null) return '';
  return `<strong>${label}</strong><pre>${escapeHtml(JSON.stringify(value, null, 2))}</pre>`;
}

/**
 * Order-id från target_id, oavsett om det är ett GID
 * (gid://shopify/Order/123) eller bara siffror.
 */
function orderIdFrom(entry) {
  if (entry.target_type !== 'order' || !entry.target_id) return null;
  const id = String(entry.target_id).split('/').pop();
  return /^\d+$/.test(id) ? id : null;
}

function renderActions(entry) {
  const orderId = orderIdFrom(entry);
  if (!orderId) return '';

  const buttons = [];

  if (entry.action.startsWith('email.')) {
    buttons.push(`
      <form method="post" action="/orders/${orderId}/resend-email">
        <button type="submit" class="button-secondary">Skicka mejlet igen</button>
      </form>`);
  }

  if (entry.action === 'download.limit_reached') {
    buttons.push(`
      <form method="post" action="/orders/${orderId}/reset-downloads">
        <button type="submit" class="button-secondary">Återställ nedladdningar</button>
      </form>`);
  }

  return buttons.length ? `<div style="display: grid; gap: 0.4rem; margin-top: 0.4rem;">${buttons.join('')}</div>` : '';
}

function renderRow(entry) {
  const target = entry.target_title || entry.target_type
    ? `${escapeHtml(entry.target_title ?? '')}
       ${entry.target_type ? `<div class="muted">${escapeHtml(entry.target_type)} · ${escapeHtml(entry.target_id ?? '')}</div>` : ''}`
    : '';

  const batch = entry.batch_id
    ? `<div class="muted"><a href="/logs?batch=${entry.batch_id}">Batch ${entry.batch_id.slice(0, 8)}</a></div>`
    : '';

  const details = entry.before || entry.after
    ? `<details><summary>Visa</summary>${renderJson('Före', entry.before)}${renderJson('Efter', entry.after)}</details>`
    : '';

  return `
    <tr class="status-${escapeHtml(entry.status)}">
      <td class="nowrap">${timeFormat.format(new Date(entry.created_at))}</td>
      <td>${escapeHtml(entry.source)}</td>
      <td><code>${escapeHtml(entry.action)}</code></td>
      <td><span class="badge badge-${escapeHtml(entry.status)}">${STATUS_LABELS[entry.status] ?? escapeHtml(entry.status)}</span></td>
      <td>${target}</td>
      <td>${escapeHtml(entry.message ?? '')}${batch}</td>
      <td>${details}${renderActions(entry)}</td>
    </tr>`;
}

export function renderLogsPage({ logs, count, page, pages, filters }) {
  const table = logs.length
    ? `<table>
        <thead>
          <tr>
            <th>Tid</th>
            <th>Källa</th>
            <th>Händelse</th>
            <th>Status</th>
            <th>Mål</th>
            <th>Meddelande</th>
            <th>Detaljer</th>
          </tr>
        </thead>
        <tbody>${logs.map(renderRow).join('')}</tbody>
      </table>`
    : `<div class="empty">Inga loggar matchar filtret.</div>`;

  const pagination = pages > 1
    ? `<nav class="pagination" aria-label="Sidor">
        ${page > 1 ? `<a class="button button-secondary" href="/logs${queryString(filters, page - 1)}">← Nyare</a>` : ''}
        <span>Sida ${page} av ${pages}</span>
        ${page < pages ? `<a class="button button-secondary" href="/logs${queryString(filters, page + 1)}">Äldre →</a>` : ''}
      </nav>`
    : '';

  const body = `
    <h1>Loggar</h1>
    <p class="muted">Allt som 13jel Studio gör – webhooks, batch-körningar, nedladdningar och manuella åtgärder. ${count} rader totalt.</p>

    <form class="toolbar" method="get" action="/logs">
      <label>Källa
        <select name="source">
          <option value="">Alla</option>
          ${options(SOURCES, filters.source)}
        </select>
      </label>
      <label>Status
        <select name="status">
          <option value="">Alla</option>
          ${options(STATUSES, filters.status, STATUS_LABELS)}
        </select>
      </label>
      <label>Sök
        <input type="search" name="q" value="${escapeHtml(filters.q)}" placeholder="Händelse, produkt, order…">
      </label>
      ${filters.batchId ? `<input type="hidden" name="batch" value="${escapeHtml(filters.batchId)}">` : ''}
      <button type="submit">Filtrera</button>
      <a class="button button-secondary" href="/logs">Rensa</a>
    </form>

    ${filters.batchId ? `<p>Visar batch <code>${escapeHtml(filters.batchId)}</code> · <a href="/logs">Visa alla</a></p>` : ''}

    ${table}
    ${pagination}

    <form method="post" action="/logs/test" style="margin-top: 2rem;">
      <button type="submit" class="button-secondary">Skapa testlogg</button>
    </form>
  `;

  return layout({ title: 'Loggar', active: 'logs', body });
}