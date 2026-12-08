import { layout, escapeHtml } from './layout.js';
import { REVIEW_DELAY_DAYS } from '../reviews.js';

const TABS = [
  { status: 'pending', label: 'Väntar' },
  { status: 'approved', label: 'Godkända' },
  { status: 'rejected', label: 'Avvisade' },
];

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Stockholm',
});

function stars(rating) {
  return `<span style="color: var(--accent); font-size: 1.2rem; letter-spacing: 0.1em;" aria-label="${rating} av 5">${'★'.repeat(rating)}<span style="color: var(--paper-dark);">${'★'.repeat(5 - rating)}</span></span>`;
}

function renderReview(review) {
  const actions = [];

  if (review.status !== 'approved') {
    actions.push(`
      <form method="post" action="/reviews/${review.id}/approve">
        <button type="submit">Godkänn</button>
      </form>`);
  }

  if (review.status !== 'rejected') {
    actions.push(`
      <form method="post" action="/reviews/${review.id}/reject">
        <button type="submit" class="button-secondary">Avvisa</button>
      </form>`);
  }

  return `
    <article class="panel" style="display: grid; gap: 0.5rem; background: var(--white);">
      <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.5rem; align-items: baseline;">
        <div>
          ${stars(review.rating)}
          <strong style="margin-left: 0.5rem;">${escapeHtml(review.product_title)}</strong>
          <span class="muted"> · ${escapeHtml(review.variant_title ?? '')}</span>
        </div>
        <span class="muted">${dateFormat.format(new Date(review.created_at))}</span>
      </div>
      ${review.title ? `<h3 style="margin: 0;">${escapeHtml(review.title)}</h3>` : ''}
      <p style="margin: 0; white-space: pre-line;">${escapeHtml(review.body)}</p>
      <p class="muted" style="margin: 0;">– ${escapeHtml(review.author_name)} · licens <code>${escapeHtml(review.license_key)}</code></p>
      <div style="display: flex; gap: 0.5rem;">${actions.join('')}</div>
    </article>`;
}

export function renderReviewsPage({ status, reviews, counts, eligible, notice = '' }) {
  const tabs = TABS.map(
    (tab) =>
      `<a class="button ${tab.status === status ? '' : 'button-secondary'}" href="/reviews?status=${tab.status}">
        ${tab.label} (${counts[tab.status]})
      </a>`
  ).join('');

  const list = reviews.length
    ? `<div style="display: grid; gap: 1rem;">${reviews.map(renderReview).join('')}</div>`
    : `<div class="empty">Inga recensioner här.</div>`;

  const body = `
    <h1>Recensioner</h1>
    <p class="muted">Recensioner från kunder som köpt och laddat ner mönster. Godkända recensioner synkas till produktens metafält och visas i butiken.</p>

    ${notice ? `<p class="panel"><strong>${escapeHtml(notice)}</strong></p>` : ''}

    <nav style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 1.5rem 0;">${tabs}</nav>

    ${list}

    <h2>Recensionsförfrågningar</h2>
    <div class="panel">
      <p style="margin-top: 0;">
        Skickas automatiskt varje morgon till kunder som laddat ner ett mönster för minst ${REVIEW_DELAY_DAYS} dagar sedan.
        Just nu väntar <strong>${eligible.withDelay}</strong> licenser på förfrågan
        (<strong>${eligible.withoutDelay}</strong> om väntetiden ignoreras).
      </p>
      <form method="post" action="/reviews/send-requests" style="display: flex; flex-wrap: wrap; gap: 1rem; align-items: center;">
        <label class="checkbox">
          <input type="checkbox" name="ignore_delay" value="1">
          Ignorera väntetiden (för test)
        </label>
        <button type="submit">Skicka förfrågningar nu</button>
      </form>
    </div>
  `;

  return layout({ title: 'Recensioner', active: 'reviews', body });
}