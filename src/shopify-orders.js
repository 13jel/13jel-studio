import { shopifyGraphQL } from './shopify.js';

function throwUserErrors(userErrors, context) {
  if (userErrors?.length) {
    throw new Error(`${context}: ${userErrors.map((e) => e.message).join(', ')}`);
  }
}

/**
 * Sparar licenserna som JSON i metafältet custom.licenses på ordern.
 */
export async function setOrderLicenses(orderGid, licenses) {
  const data = await shopifyGraphQL(
    `mutation SetLicenses($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields { id }
        userErrors { field message }
      }
    }`,
    {
      metafields: [
        {
          ownerId: orderGid,
          namespace: 'custom',
          key: 'licenses',
          type: 'json',
          value: JSON.stringify(licenses),
        },
      ],
    }
  );

  throwUserErrors(data.metafieldsSet.userErrors, 'Kunde inte spara metafält');
}

/**
 * Lägger till taggar på ordern.
 */
export async function addOrderTags(orderGid, tags) {
  const data = await shopifyGraphQL(
    `mutation AddTags($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) {
        userErrors { field message }
      }
    }`,
    { id: orderGid, tags }
  );

  throwUserErrors(data.tagsAdd.userErrors, 'Kunde inte tagga ordern');
}

/**
 * Markerar alla öppna leveransordrar som levererade.
 * Digitala mönster skickas aldrig fysiskt, så leveransen är klar direkt.
 *
 * @returns {string[]} id:n på skapade leveranser
 */
export async function fulfillOrder(orderGid) {
  const data = await shopifyGraphQL(
    `query FulfillmentOrders($id: ID!) {
      order(id: $id) {
        fulfillmentOrders(first: 10) {
          nodes { id status }
        }
      }
    }`,
    { id: orderGid }
  );

  const open = data.order.fulfillmentOrders.nodes.filter((fo) =>
    ['OPEN', 'IN_PROGRESS'].includes(fo.status)
  );

  const fulfilled = [];

  for (const fulfillmentOrder of open) {
    const result = await shopifyGraphQL(
      `mutation Fulfill($fulfillment: FulfillmentInput!) {
        fulfillmentCreate(fulfillment: $fulfillment) {
          fulfillment { id status }
          userErrors { field message }
        }
      }`,
      {
        fulfillment: {
          lineItemsByFulfillmentOrder: [{ fulfillmentOrderId: fulfillmentOrder.id }],
          notifyCustomer: false,
        },
      }
    );

    throwUserErrors(result.fulfillmentCreate.userErrors, 'Kunde inte leverera ordern');
    fulfilled.push(result.fulfillmentCreate.fulfillment.id);
  }

  return fulfilled;
}