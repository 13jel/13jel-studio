import { shopifyGraphQL } from '../src/shopify.js';

if (!process.env.APP_URL) {
  console.error('APP_URL saknas i .env');
  process.exit(1);
}

const WEBHOOKS = [
  { topic: 'ORDERS_PAID', path: '/webhooks/orders-paid' },
  { topic: 'PRODUCTS_CREATE', path: '/webhooks/products' },
  { topic: 'PRODUCTS_UPDATE', path: '/webhooks/products' },
];

const existing = await shopifyGraphQL(`
  query {
    webhookSubscriptions(first: 50) {
      nodes { id topic uri }
    }
  }
`);

const current = existing.webhookSubscriptions.nodes;
console.log('Befintliga webhooks:', current);

let failed = false;

for (const { topic, path } of WEBHOOKS) {
  const uri = `${process.env.APP_URL}${path}`;

  if (current.some((hook) => hook.topic === topic && hook.uri === uri)) {
    console.log(`✓ ${topic} är redan registrerad till ${uri}`);
    continue;
  }

  const data = await shopifyGraphQL(
    `mutation CreateWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
      webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
        webhookSubscription { id topic uri }
        userErrors { field message }
      }
    }`,
    { topic, webhookSubscription: { uri, format: 'JSON' } }
  );

  const { webhookSubscription, userErrors } = data.webhookSubscriptionCreate;

  if (userErrors.length) {
    console.error(`✗ ${topic}:`, userErrors);
    failed = true;
  } else {
    console.log(`+ ${topic} registrerad:`, webhookSubscription.uri);
  }
}

process.exit(failed ? 1 : 0);