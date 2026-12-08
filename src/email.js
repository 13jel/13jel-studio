import { downloadUrl, DOWNLOAD_DAYS, DOWNLOAD_LIMIT } from './downloads.js';
import { escapeHtml } from './views/layout.js';

const SHOP_URL = `https://${process.env.SHOPIFY_SHOP}.myshopify.com`;

/* ---------- Gemensamt ---------- */

function emailShell({ intro, rows, footer }) {
  return `<!doctype html>
<html lang="sv">
<body style="margin: 0; padding: 24px; background: #f3e9d8; font-family: Arial, sans-serif; color: #2b2420;">
  <table role="presentation" width="100%" style="max-width: 560px; margin: 0 auto; background: #fffaf2; border: 3px solid #2b2420; border-radius: 14px;">
    <tr>
      <td style="padding: 24px; border-bottom: 3px solid #2b2420;">
        <p style="margin: 0; font-size: 28px; font-weight: bold;">13jel</p>
        <p style="margin: 8px 0 0;">${intro}</p>
      </td>
    </tr>
    ${rows}
    <tr>
      <td style="padding: 16px 24px; font-size: 14px; color: #5c4f45;">
        ${footer}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function button(href, label) {
  return `<a href="${href}"
     style="display: inline-block; padding: 10px 18px; background: #c8553d; color: #fffaf2; font-weight: bold; text-decoration: none; border: 3px solid #2b2420; border-radius: 10px;">
    ${escapeHtml(label)}
  </a>`;
}

async function sendEmail({ to, subject, html, text }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      html,
      text,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(`Resend ${response.status}: ${data.message ?? JSON.stringify(data)}`);
  }

  return data.id;
}

/* ---------- Licensmejl ---------- */

/**
 * Skickar licensnycklar och nedladdningslänkar.
 * @returns {string} Resends id för mejlet
 */
export async function sendLicenseEmail({ order, licenses, to }) {
  const rows = licenses
    .map(
      (license) => `
      <tr>
        <td style="padding: 16px; border-bottom: 2px solid #2b2420;">
          <p style="margin: 0 0 4px; font-size: 18px; font-weight: bold;">${escapeHtml(license.product_title)}</p>
          <p style="margin: 0 0 8px; color: #5c4f45;">Licens: ${escapeHtml(license.variant_title ?? '')}</p>
          <p style="margin: 0 0 12px; font-family: monospace; font-size: 15px;">${escapeHtml(license.license_key)}</p>
          ${button(downloadUrl(license.license_key), 'Ladda ner mönstret')}
        </td>
      </tr>`
    )
    .join('');

  const html = emailShell({
    intro: `Tack för ditt köp! Här är dina mönster från order ${escapeHtml(order.name)}.`,
    rows,
    footer: `
      <p style="margin: 0 0 8px;">Länkarna gäller i ${DOWNLOAD_DAYS} dagar och varje mönster kan laddas ner ${DOWNLOAD_LIMIT} gånger. Spara filerna på ett säkert ställe.</p>
      <p style="margin: 0 0 8px;">Spara också licensnyckeln – den visar att du har rätt att använda mönstret.</p>
      <p style="margin: 0;"><a href="${SHOP_URL}/pages/licensvillkor" style="color: #c8553d;">Läs licensvillkoren</a></p>`,
  });

  const text = [
    `Tack för ditt köp! Här är dina mönster från order ${order.name}.`,
    '',
    ...licenses.flatMap((license) => [
      `${license.product_title} (${license.variant_title})`,
      `Licensnyckel: ${license.license_key}`,
      `Ladda ner: ${downloadUrl(license.license_key)}`,
      '',
    ]),
    `Länkarna gäller i ${DOWNLOAD_DAYS} dagar och varje mönster kan laddas ner ${DOWNLOAD_LIMIT} gånger.`,
    `Licensvillkor: ${SHOP_URL}/pages/licensvillkor`,
  ].join('\n');

  return sendEmail({
    to,
    subject: `Dina mönster från 13jel (${order.name})`,
    html,
    text,
  });
}

/* ---------- Recensionsförfrågan ---------- */

export function reviewUrl(licenseKey) {
  return `${process.env.APP_URL}/review/${licenseKey}`;
}

/**
 * Ber kunden recensera de mönster som köptes i en order.
 * @returns {string} Resends id för mejlet
 */
export async function sendReviewRequestEmail({ to, orderName, licenses }) {
  const rows = licenses
    .map(
      (license) => `
      <tr>
        <td style="padding: 16px; border-bottom: 2px solid #2b2420;">
          <p style="margin: 0 0 4px; font-size: 18px; font-weight: bold;">${escapeHtml(license.product_title)}</p>
          <p style="margin: 0 0 12px; color: #5c4f45;">Licens: ${escapeHtml(license.variant_title ?? '')}</p>
          ${button(reviewUrl(license.license_key), 'Lämna en recension')}
        </td>
      </tr>`
    )
    .join('');

  const html = emailShell({
    intro: `Hej! Hur blev det med mönstren från order ${escapeHtml(orderName)}? Jag blir väldigt glad om du vill berätta vad du tyckte – det tar bara en minut och hjälper andra att hitta rätt.`,
    rows,
    footer: `<p style="margin: 0;">Recensionen granskas innan den publiceras i butiken. Har du frågor eller problem med en fil? Svara på det här mejlet eller <a href="${SHOP_URL}/pages/kontakt" style="color: #c8553d;">kontakta mig</a>.</p>`,
  });

  const text = [
    `Hej! Hur blev det med mönstren från order ${orderName}?`,
    'Jag blir väldigt glad om du vill berätta vad du tyckte.',
    '',
    ...licenses.flatMap((license) => [
      `${license.product_title} (${license.variant_title})`,
      `Recensera: ${reviewUrl(license.license_key)}`,
      '',
    ]),
    'Recensionen granskas innan den publiceras i butiken.',
  ].join('\n');

  return sendEmail({
    to,
    subject: 'Hur blev det med ditt mönster från 13jel?',
    html,
    text,
  });
}