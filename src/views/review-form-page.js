import { escapeHtml } from './layout.js';

const SHOP_URL = () => `https://${process.env.SHOPIFY_SHOP}.myshopify.com`;

function shell(title, content) {
  return `<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} · 13jel</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 1.5rem;
      background: #f3e9d8;
      color: #2b2420;
      font-family: system-ui, sans-serif;
      line-height: 1.5;
    }
    .card {
      width: 100%;
      max-width: 34rem;
      padding: 2rem;
      background: #fffaf2;
      border: 3px solid #2b2420;
      border-radius: 14px;
      box-shadow: 4px 4px 0 #2b2420;
    }
    .brand { margin: 0 0 1rem; font-weight: 700; font-size: 1.25rem; }
    h1 { margin: 0 0 0.25rem; font-size: 1.6rem; }
    .muted { color: #5c4f45; }
    .small { font-size: 0.85rem; color: #5c4f45; }
    form { display: grid; gap: 1rem; margin-top: 1.5rem; }
    label { display: grid; gap: 0.3rem; font-weight: 700; }
    input[type="text"], textarea {
      font: inherit;
      padding: 0.6rem 0.75rem;
      background: #fff;
      color: #2b2420;
      border: 2px solid #2b2420;
      border-radius: 10px;
    }
    textarea { resize: vertical; }
    input:focus-visible, textarea:focus-visible, button:focus-visible {
      outline: 3px solid #588157;
      outline-offset: 2px;
    }

    /* Stjärnor: radioknappar i omvänd ordning så att ~ markerar lägre betyg */
    .stars { border: 0; padding: 0; margin: 0; }
    .stars legend { font-weight: 700; margin-bottom: 0.3rem; }
    .stars__row { display: flex; flex-direction: row-reverse; justify-content: flex-end; gap: 0.15rem; }
    .stars input { position: absolute; opacity: 0; pointer-events: none; }
    .stars label { font-size: 2.4rem; line-height: 1; color: #d9c8a9; cursor: pointer; }
    .stars input:checked ~ label,
    .stars label:hover,
    .stars label:hover ~ label { color: #c8553d; }
    .stars input:focus-visible + label { outline: 3px solid #588157; border-radius: 6px; }

    button, .button {
      display: inline-block;
      padding: 0.75rem 1.4rem;
      font: inherit;
      font-weight: 700;
      background: #c8553d;
      color: #fffaf2;
      text-decoration: none;
      border: 3px solid #2b2420;
      border-radius: 10px;
      box-shadow: 3px 3px 0 #2b2420;
      cursor: pointer;
    }
    .error {
      padding: 0.6rem 0.8rem;
      background: #fbe4df;
      border: 2px solid #c8553d;
      border-radius: 10px;
      font-weight: 700;
    }
  </style>
</head>
<body>
  <main class="card">
    <p class="brand">13jel</p>
    ${content}
  </main>
</body>
</html>`;
}

export function renderReviewForm({ license, error = '', values = {} }) {
  const stars = [5, 4, 3, 2, 1]
    .map(
      (value) => `
        <input type="radio" id="star${value}" name="rating" value="${value}" ${Number(values.rating) === value ? 'checked' : ''} required>
        <label for="star${value}" title="${value} av 5">★</label>`
    )
    .join('');

  return shell(
    'Lämna en recension',
    `
    <h1>${escapeHtml(license.product_title)}</h1>
    <p class="muted">Licens: ${escapeHtml(license.variant_title ?? '')}</p>

    ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}

    <form method="post">
      <fieldset class="stars">
        <legend>Ditt betyg</legend>
        <div class="stars__row">${stars}</div>
      </fieldset>

      <label>Rubrik <span class="small">(valfri)</span>
        <input type="text" name="title" maxlength="100" value="${escapeHtml(values.title ?? '')}" placeholder="t.ex. Perfekt till barnrummet">
      </label>

      <label>Din recension
        <textarea name="body" rows="6" minlength="10" maxlength="2000" required placeholder="Vad använde du mönstret till? Hur blev resultatet?">${escapeHtml(values.body ?? '')}</textarea>
      </label>

      <label>Namn som visas
        <input type="text" name="author_name" maxlength="50" required value="${escapeHtml(values.author_name ?? '')}" placeholder="t.ex. ditt förnamn">
      </label>

      <p class="small">Recensionen granskas innan den publiceras i butiken och visas med namnet du anger.</p>

      <div><button type="submit">Skicka recension</button></div>
    </form>
    `
  );
}

export function renderReviewThanks({ license }) {
  return shell(
    'Tack!',
    `
    <h1>Tack för din recension!</h1>
    <p>Din recension av <strong>${escapeHtml(license.product_title)}</strong> är mottagen och publiceras så snart den har granskats.</p>
    <a class="button" href="${SHOP_URL()}/collections/all">Se fler mönster</a>
    `
  );
}

export function renderReviewMessage({ title, text }) {
  return shell(
    title,
    `
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(text)}</p>
    <a class="button" href="${SHOP_URL()}">Till 13jel</a>
    `
  );
}