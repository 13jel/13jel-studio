import { escapeHtml } from './layout.js';

export function renderDownloadMessage({ title, text }) {
  const shopUrl = `https://${process.env.SHOPIFY_SHOP}.myshopify.com`;

  return `<!doctype html>
<html lang="sv">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} · 13jel</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      padding: 1.5rem;
      background: #f3e9d8;
      color: #2b2420;
      font-family: system-ui, sans-serif;
    }
    .card {
      max-width: 30rem;
      padding: 2rem;
      background: #fffaf2;
      border: 3px solid #2b2420;
      border-radius: 14px;
      box-shadow: 4px 4px 0 #2b2420;
    }
    h1 { margin-top: 0; }
    a {
      display: inline-block;
      margin-top: 1rem;
      padding: 0.6rem 1.2rem;
      background: #c8553d;
      color: #fffaf2;
      font-weight: 700;
      text-decoration: none;
      border: 3px solid #2b2420;
      border-radius: 10px;
    }
  </style>
</head>
<body>
  <div class="card">
    <p><strong>13jel</strong></p>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(text)}</p>
    <a href="${shopUrl}/pages/kontakt">Kontakta 13jel</a>
  </div>
</body>
</html>`;
}