import { shopifyGraphQL } from '../src/shopify.js';

const uri = `${process.env.APP_URL}/webhooks/orders-paid`;

if (!process.env.APP_URL) {
  console.error('APP_URL saknas i .env');
  process.exit(1);
}

const existing = await shopifyGraphQL(`
  query {
    webhookSubscriptions(first: 25) {
      nodes { id topic uri }
    }
  }
`);

console.log('Befintliga webhooks:', existing.webhookSubscriptions.nodes);

const alreadyRegistered = existing.webhookSubscriptions.nodes.some(
  (hook) => hook.topic === 'ORDERS_PAID' && hook.uri === uri
);

if (alreadyRegistered) {
  console.log(`ORDERS_PAID är redan registrerad till ${uri}`);
  process.exit(0);
}

const data = await shopifyGraphQL(
  `mutation CreateWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
      webhookSubscription { id topic uri }
      userErrors { field message }
    }
  }`,
  {
    topic: 'ORDERS_PAID',
    webhookSubscription: { uri, format: 'JSON' },
  }
);

const { webhookSubscription, userErrors } = data.webhookSubscriptionCreate;

if (userErrors.length) {
  console.error('Kunde inte registrera webhook:', userErrors);
  process.exit(1);
}

console.log('Registrerad:', webhookSubscription);