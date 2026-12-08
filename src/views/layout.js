export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function swatches(colors = []) {
  if (!colors.length) return '<span class="muted">–</span>';
  return `<span class="swatches">${colors
    .map((hex) => `<span class="swatch" style="background:${escapeHtml(hex)}" title="${escapeHtml(hex)}"></span>`)
    .join('')}</span>`;
}

export function layout({ title, active = '', body }) {
  const navLink = (href, label, key) =>
    `<a href="${href}" ${active === key ? 'aria-current="page"' : ''}>${label}</a>`;

  return `<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} · 13jel Studio</title>
  <style>
    :root {
      --paper: #f3e9d8;
      --paper-dark: #e6d5b8;
      --ink: #2b2420;
      --ink-soft: #5c4f45;
      --accent: #c8553d;
      --green: #588157;
      --white: #fffaf2;
      --border: 2px solid var(--ink);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, sans-serif;
      background: var(--paper);
      color: var(--ink);
      font-size: 15px;
    }
    a { color: var(--accent); }
    header {
      display: flex;
      align-items: center;
      gap: 2rem;
      padding: 1rem 2rem;
      background: var(--ink);
      color: var(--paper);
    }
    header strong { font-size: 1.2rem; }
    header nav { display: flex; gap: 1.25rem; }
    header nav a { color: var(--paper); text-decoration: none; font-weight: 600; }
    header nav a[aria-current="page"] { border-bottom: 3px solid var(--accent); }
    main { padding: 2rem; max-width: 1400px; margin: 0 auto; }
    h1 { margin: 0 0 1rem; }
    h2 { margin: 2rem 0 0.75rem; font-size: 1.2rem; }
    .muted { color: var(--ink-soft); font-size: 0.85rem; }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: end;
      gap: 0.75rem;
      padding: 1rem;
      margin-bottom: 1rem;
      background: var(--paper-dark);
      border: var(--border);
      border-radius: 10px;
    }
    label { display: flex; flex-direction: column; gap: 0.25rem; font-weight: 600; font-size: 0.85rem; }
    label.checkbox { flex-direction: row; align-items: center; gap: 0.5rem; font-weight: 500; font-size: 0.95rem; }
    input, select, button {
      font: inherit;
      padding: 0.45rem 0.7rem;
      border: var(--border);
      border-radius: 8px;
      background: var(--white);
      color: var(--ink);
    }
    input[type="checkbox"] { width: 1.1rem; height: 1.1rem; padding: 0; accent-color: var(--accent); }
    button, .button {
      background: var(--accent);
      color: var(--white);
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      display: inline-block;
    }
    .button-secondary { background: var(--white); color: var(--ink); }
    table {
      width: 100%;
      border-collapse: collapse;
      background: var(--white);
      border: var(--border);
    }
    th, td { padding: 0.6rem 0.75rem; text-align: left; vertical-align: middle; border-bottom: 1px solid var(--paper-dark); }
    th { background: var(--ink); color: var(--paper); font-size: 0.85rem; position: sticky; top: 0; }
    tr.status-error td { background: #fbe4df; }
    .nowrap { white-space: nowrap; }
    code { font-size: 0.85rem; }
    pre {
      max-width: 420px;
      max-height: 260px;
      overflow: auto;
      margin: 0.25rem 0 0.5rem;
      padding: 0.5rem;
      background: var(--paper);
      border-radius: 6px;
      font-size: 0.8rem;
    }
    .badge {
      display: inline-block;
      padding: 0.15rem 0.55rem;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 700;
      border: 2px solid var(--ink);
    }
    .badge-success { background: #d8e8d0; }
    .badge-error { background: #f2b8aa; }
    .badge-info, .badge-skipped { background: var(--paper-dark); }
    .pagination { display: flex; gap: 0.5rem; justify-content: center; align-items: center; margin-top: 1rem; }
    .empty { padding: 2rem; text-align: center; background: var(--white); border: var(--border); border-radius: 10px; }
    .panel {
      padding: 1rem 1.25rem;
      background: var(--paper-dark);
      border: var(--border);
      border-radius: 10px;
    }
    .panel fieldset { border: 0; padding: 0; margin: 0.75rem 0 0; }
    .error-message { color: var(--accent); font-weight: 700; }
    .thumb {
      width: 48px;
      height: 48px;
      object-fit: cover;
      border: 2px solid var(--ink);
      border-radius: 6px;
      display: block;
    }
    .swatches { display: inline-flex; border: 2px solid var(--ink); border-radius: 6px; overflow: hidden; }
    .swatch { width: 22px; height: 22px; display: block; }
    .summary { display: flex; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 1rem; }
  </style>
</head>
<body>
  <header>
    <strong>13jel Studio</strong>
    <nav>
      ${navLink('/batch', 'Batch', 'batch')}
      ${navLink('/stats', 'Statistik', 'stats')}
      ${navLink('/reviews', 'Recensioner', 'reviews')}
      ${navLink('/logs', 'Loggar', 'logs')}
    </nav>
  </header>
  <main>
    ${body}
  </main>
</body>
</html>`;
}