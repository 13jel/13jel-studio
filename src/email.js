import { downloadUrl, DOWNLOAD_DAYS, DOWNLOAD_LIMIT } from './downloads.js';
import { escapeHtml } from './views/layout.js';

const SHOP_URL = `https://${process.env.SHOPIFY_SHOP}.myshopify.com`;

function renderHtml(order, licenses) {
  const rows = licenses
    .map(
      (license) => `
      <tr>
        <td style="padding: 16px; border-bottom: 2px solid #2b2420;">
          <p style="margin: 0 0 4px; font-size: 18px; font-weight: bold;">${escapeHtml(license.product_title)}</p>
          <p style="margin: 0 0 8px; color: #5c4f45;">Licens: ${escapeHtml(license.variant_title ?? '')}</p>
          <p style="margin: 0 0 12px; font-family: monospace; font-size: 15px;">${escapeHtml(license.license_key)}</p>
          <a href="${downloadUrl(license.license_key)}"
             style="display: inline-block; padding: 10px 18px; background: #c8553d; color: #fffaf2; font-weight: bold; text-decoration: none; border: 3px solid #2b2420; border-radius: 10px;">
            Ladda ner mönstret
          </a>
        </td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="sv">
<body style="margin: 0; padding: 24px; background: #f3e9d8; font-family: Arial, sans-serif; color: #2b2420;">
  <table role="presentation" width="100%" style="max-width: 560px; margin: 0 auto; background: #fffaf2; border: 3px solid #2b2420; border-radius: 14px;">
    <tr>
      <td style="padding: 24px; border-bottom: 3px solid #2b2420;">
        <p style="margin: 0; font-size: 28px; font-weight: bold;">13jel</p>
        <p style="margin: 8px 0 0;">Tack för ditt köp! Här är dina mönster från order ${escapeHtml(order.name)}.</p>
      </td>
    </tr>
    ${rows}
    <tr>
      <td style="padding: 16px 24px; font-size: 14px; color: #5c4f45;">
        <p style="margin: 0 0 8px;">Länkarna gäller i ${DOWNLOAD_DAYS} dagar och varje mönster kan laddas ner ${DOWNLOAD_LIMIT} gånger. Spara filerna på ett säkert ställe.</p>
        <p style="margin: 0 0 8px;">Spara också licensnyckeln – den visar att du har rätt att använda mönstret.</p>
        <p style="margin: 0;"><a href="${SHOP_URL}/pages/licensvillkor" style="color: #c8553d;">Läs licensvillkoren</a></p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderText(order, licenses) {
  const lines = licenses.map(
    (license) =>
      `${license.product_title} (${license.variant_title})\nLicensnyckel: ${license.license_key}\nLadda ner: ${downloadUrl(license.license_key)}`
  );

  return [
    `Tack för ditt köp! Här är dina mönster från order ${order.name}.`,
    '',
    ...lines.flatMap((line) => [line, '']),
    `Länkarna gäller i ${DOWNLOAD_DAYS} dagar och varje mönster kan laddas ner ${DOWNLOAD_LIMIT} gånger.`,
    `Licensvillkor: ${SHOP_URL}/pages/licensvillkor`,
  ].join('\n');
}

/**
 * Skickar licensmejlet via Resend.
 * @returns {string} Resends id för mejlet
 */
export async function sendLicenseEmail({ order, licenses, to }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: `Dina mönster från 13jel (${order.name})`,
      html: renderHtml(order, licenses),
      text: renderText(order, licenses),
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Resend ${response.status}: ${data.message ?? JSON.stringify(data)}`);
  }

  return data.id;
}