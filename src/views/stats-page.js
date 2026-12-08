import { layout, escapeHtml } from './layout.js';
import { PERIODS } from '../stats.js';

const timeFormat = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Stockholm',
});

function money(amount, currency) {
  return new Intl.NumberFormat('sv-SE', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}

function percent(share) {
  return `${Math.round(share * 100)} %`;
}

function tile(label, value, note = '') {
  return `
    <div class="stat-tile">
      <span class="stat-tile__label">${escapeHtml(label)}</span>
      <strong class="stat-tile__value">${escapeHtml(value)}</strong>
      ${note ? `<span class="muted">${escapeHtml(note)}</span>` : ''}
    </div>`;
}

function bars(rows, formatValue) {
  if (!rows.length) return '<p class="muted">Ingen data för perioden.</p>';

  const max = Math.max(...rows.map((row) => row.value), 1);

  return `
    <div class="bars">
      ${rows
        .map(
          (row) => `
          <div class="bar-row">
            <span class="bar-label">${escapeHtml(row.label)}</span>
            <span class="bar-track"><span class="bar-fill" style="width: ${(row.value / max) * 100}%;"></span></span>
            <span class="bar-value">${escapeHtml(formatValue(row))}</span>
          </div>`
        )
        .join('')}
    </div>`;
}

export function renderStatsPage(stats) {
  const { period, currency, totals } = stats;

  const periodLinks = Object.entries(PERIODS)
    .map(
      ([value, label]) =>
        `<a class="button ${value === period ? '' : 'button-secondary'}" href="/stats?period=${value}">${label}</a>`
    )
    .join('');

  const notDownloaded = stats.notDownloaded.length
    ? `<table>
        <thead><tr><th>Köpt</th><th>Order</th><th>Mönster</th><th>Licens</th></tr></thead>
        <tbody>
          ${stats.notDownloaded
            .slice(0, 10)
            .map(
              (license) => `
              <tr>
                <td class="nowrap">${timeFormat.format(new Date(license.created_at))}</td>
                <td><a href="/logs?q=${encodeURIComponent(license.order_name ?? '')}">${escapeHtml(license.order_name)}</a></td>
                <td>${escapeHtml(license.product_title)}</td>
                <td>${escapeHtml(license.variant_title)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>`
    : '<p class="muted">Alla licenser har laddats ner. 🎉</p>';

  const errors = stats.errors.length
    ? `<table>
        <thead><tr><th>Tid</th><th>Händelse</th><th>Mål</th><th>Meddelande</th></tr></thead>
        <tbody>
          ${stats.errors
            .map(
              (entry) => `
              <tr class="status-error">
                <td class="nowrap">${timeFormat.format(new Date(entry.created_at))}</td>
                <td><code>${escapeHtml(entry.action)}</code></td>
                <td>${escapeHtml(entry.target_title ?? '')}</td>
                <td>${escapeHtml(entry.message ?? '')}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
      <p><a href="/logs?status=error">Visa alla fel i loggen →</a></p>`
    : '<p class="muted">Inga fel under perioden.</p>';

  const body = `
    <style>
      .periods { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1.5rem; }
      .stat-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: 1rem; }
      .stat-tile {
        display: flex; flex-direction: column; gap: 0.25rem;
        padding: 1rem 1.25rem; background: var(--white);
        border: var(--border); border-radius: 10px; box-shadow: 3px 3px 0 var(--ink);
      }
      .stat-tile__label { font-size: 0.85rem; font-weight: 600; color: var(--ink-soft); }
      .stat-tile__value { font-size: 1.75rem; }
      .stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr)); gap: 1.5rem; margin-top: 1.5rem; }
      .bars { display: grid; gap: 0.6rem; }
      .bar-row { display: grid; grid-template-columns: 9rem 1fr 7rem; gap: 0.75rem; align-items: center; }
      .bar-label { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bar-track { height: 1.1rem; background: var(--paper); border: 2px solid var(--ink); border-radius: 999px; overflow: hidden; }
      .bar-fill { display: block; height: 100%; background: var(--accent); }
      .bar-value { text-align: right; font-weight: 700; font-size: 0.9rem; }
    </style>

    <h1>Statistik</h1>
    <p class="muted">Försäljning från Shopify, licenser, nedladdningar och fel från 13jel Studio.</p>

    <nav class="periods" aria-label="Period">${periodLinks}</nav>

    <div class="stat-tiles">
      ${tile('Ordrar', String(totals.orders))}
      ${tile('Intäkt', money(totals.revenue, currency), 'inkl. moms')}
      ${tile('Sålda licenser', String(totals.licenses))}
      ${tile('Nedladdningar', String(totals.downloads))}
      ${tile('Licenser nedladdade', percent(totals.downloadedShare), 'andel som laddats ner minst en gång')}
      ${tile('Batchkörningar', String(totals.batches))}
    </div>

    <div class="stat-grid">
      <section class="panel">
        <h2>Licenser per typ</h2>
        ${bars(stats.byLicense, (row) => `${row.value} st · ${money(row.revenue, currency)}`)}
      </section>

      <section class="panel">
        <h2>Mest sålda mönster</h2>
        ${bars(stats.topSold, (row) => `${row.value} st`)}
      </section>

      <section class="panel">
        <h2>Mest nedladdade mönster</h2>
        ${bars(stats.topDownloaded, (row) => `${row.value} ggr`)}
      </section>
    </div>

    <h2>Att följa upp</h2>

    <h3>Licenser som inte laddats ner efter 2 dagar (${stats.notDownloaded.length})</h3>
    ${notDownloaded}

    <h3>Senaste felen</h3>
    ${errors}
  `;

  return layout({ title: 'Statistik', active: 'stats', body });
}