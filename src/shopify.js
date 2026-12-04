/**
 * Shopify Admin API (GraphQL)
 * Hämtar access token via client credentials grant och cachar den
 * tills strax innan den går ut (24 h).
 */

const SHOP = process.env.SHOPIFY_SHOP;
const API_VERSION = process.env.SHOPIFY_API_VERSION || '2026-10';

let cachedToken = null;
let expiresAt = 0;

async function getAccessToken() {
  // Återanvänd token om den gäller minst en minut till
  if (cachedToken && Date.now() < expiresAt - 60_000) {
    return cachedToken;
  }

  const response = await fetch(`https://${SHOP}.myshopify.com/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.SHOPIFY_CLIENT_ID,
      client_secret: process.env.SHOPIFY_CLIENT_SECRET,
    }),
  });

  if (!response.ok) {
    throw new Error(`Kunde inte hämta access token: ${response.status} ${await response.text()}`);
  }

  const data = await response.json();
  cachedToken = data.access_token;
  expiresAt = Date.now() + data.expires_in * 1000;

  return cachedToken;
}

export async function shopifyGraphQL(query, variables = {}) {
  const token = await getAccessToken();

  const response = await fetch(
    `https://${SHOP}.myshopify.com/admin/api/${API_VERSION}/graphql.json`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': token,
      },
      body: JSON.stringify({ query, variables }),
    }
  );

  const json = await response.json();

  if (!response.ok || json.errors) {
    throw new Error(`Shopify GraphQL-fel: ${JSON.stringify(json.errors ?? json)}`);
  }

  return json.data;
}