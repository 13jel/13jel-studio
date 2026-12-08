import { shopifyGraphQL } from './shopify.js';

const PRODUCT_FIELDS = `
  id
  title
  handle
  status
  tags
  priceRangeV2 {
    minVariantPrice { amount currencyCode }
    maxVariantPrice { amount currencyCode }
  }
  featuredMedia {
    id
    preview { image { url(transform: { maxWidth: 400 }) } }
  }
  palette: metafield(namespace: "custom", key: "palette") { value }
  dominant: metafield(namespace: "custom", key: "dominant_color") { value }
  families: metafield(namespace: "custom", key: "color_families") { value }
  paletteSource: metafield(namespace: "custom", key: "palette_source") { value }
  variants(first: 10) {
    nodes { id title sku price }
  }
  collections(first: 20) {
    nodes { id title }
  }
`;

function parseList(metafield) {
  if (!metafield?.value) return [];
  try {
    return JSON.parse(metafield.value);
  } catch {
    return [];
  }
}

function normalize(node) {
  return {
    id: node.id,
    title: node.title,
    handle: node.handle,
    status: node.status,
    tags: node.tags,
    imageUrl: node.featuredMedia?.preview?.image?.url ?? null,
    mediaId: node.featuredMedia?.id ?? null,
    priceMin: Number(node.priceRangeV2.minVariantPrice.amount),
    priceMax: Number(node.priceRangeV2.maxVariantPrice.amount),
    currency: node.priceRangeV2.minVariantPrice.currencyCode,
    palette: parseList(node.palette),
    dominant: node.dominant?.value ?? null,
    families: parseList(node.families),
    paletteSource: node.paletteSource?.value ?? null,
    variants: node.variants.nodes,
    collections: node.collections.nodes,
  };
}

function assertNoUserErrors(userErrors, context) {
  if (userErrors?.length) {
    throw new Error(`${context}: ${userErrors.map((e) => e.message).join(', ')}`);
  }
}

/* ---------- Läsa ---------- */

/**
 * Hämtar alla produkter (pagineras med 100 åt gången).
 */
export async function listProducts() {
  const products = [];
  let cursor = null;

  do {
    const data = await shopifyGraphQL(
      `query Products($cursor: String) {
        products(first: 100, after: $cursor, sortKey: TITLE) {
          pageInfo { hasNextPage endCursor }
          nodes { ${PRODUCT_FIELDS} }
        }
      }`,
      { cursor }
    );

    products.push(...data.products.nodes.map(normalize));
    cursor = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (cursor);

  return products;
}

/**
 * Hämtar ett enskilt mönster. Returnerar null om det inte finns.
 */
export async function getProduct(productId) {
  const data = await shopifyGraphQL(
    `query Product($id: ID!) {
      product(id: $id) { ${PRODUCT_FIELDS} }
    }`,
    { id: productId }
  );

  return data.product ? normalize(data.product) : null;
}

/**
 * Manuella kollektioner – bara dessa kan man lägga till/ta bort produkter i.
 */
export async function listManualCollections() {
  const data = await shopifyGraphQL(`
    query {
      collections(first: 100, sortKey: TITLE, query: "collection_type:custom") {
        nodes { id title }
      }
    }
  `);
  return data.collections.nodes;
}

/* ---------- Palett ---------- */

/**
 * Sparar palett, dominant färg och färgfamiljer som metafält.
 * sourceId = media-id för bilden paletten räknades fram från,
 * så att samma bild inte räknas om i onödan.
 */
export async function setProductPalette(productId, { colors, dominant, families }, sourceId = null) {
  const metafields = [
    {
      ownerId: productId,
      namespace: 'custom',
      key: 'palette',
      type: 'list.color',
      value: JSON.stringify(colors.map((c) => c.hex)),
    },
    {
      ownerId: productId,
      namespace: 'custom',
      key: 'dominant_color',
      type: 'color',
      value: dominant,
    },
    {
      ownerId: productId,
      namespace: 'custom',
      key: 'color_families',
      type: 'list.single_line_text_field',
      value: JSON.stringify(families),
    },
  ];

  if (sourceId) {
    metafields.push({
      ownerId: productId,
      namespace: 'custom',
      key: 'palette_source',
      type: 'single_line_text_field',
      value: sourceId,
    });
  }

  const data = await shopifyGraphQL(
    `mutation SetPalette($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields { key value }
        userErrors { field message }
      }
    }`,
    { metafields }
  );

  assertNoUserErrors(data.metafieldsSet.userErrors, 'Kunde inte spara palett');
}

/* ---------- Pris ---------- */

/**
 * @param {{ id: string, price: number }[]} variants
 */
export async function updateVariantPrices(productId, variants) {
  const data = await shopifyGraphQL(
    `mutation UpdatePrices($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
      productVariantsBulkUpdate(productId: $productId, variants: $variants) {
        productVariants { id price }
        userErrors { field message }
      }
    }`,
    {
      productId,
      variants: variants.map((v) => ({ id: v.id, price: v.price.toFixed(2) })),
    }
  );

  assertNoUserErrors(data.productVariantsBulkUpdate.userErrors, 'Kunde inte uppdatera priser');
}

/* ---------- Taggar ---------- */

export async function addProductTags(productId, tags) {
  const data = await shopifyGraphQL(
    `mutation AddTags($id: ID!, $tags: [String!]!) {
      tagsAdd(id: $id, tags: $tags) { userErrors { field message } }
    }`,
    { id: productId, tags }
  );
  assertNoUserErrors(data.tagsAdd.userErrors, 'Kunde inte lägga till taggar');
}

export async function removeProductTags(productId, tags) {
  const data = await shopifyGraphQL(
    `mutation RemoveTags($id: ID!, $tags: [String!]!) {
      tagsRemove(id: $id, tags: $tags) { userErrors { field message } }
    }`,
    { id: productId, tags }
  );
  assertNoUserErrors(data.tagsRemove.userErrors, 'Kunde inte ta bort taggar');
}

/* ---------- Kollektioner ---------- */

export async function addProductToCollection(collectionId, productId) {
  const data = await shopifyGraphQL(
    `mutation AddToCollection($id: ID!, $productIds: [ID!]!) {
      collectionAddProducts(id: $id, productIds: $productIds) {
        collection { id }
        userErrors { field message }
      }
    }`,
    { id: collectionId, productIds: [productId] }
  );
  assertNoUserErrors(data.collectionAddProducts.userErrors, 'Kunde inte lägga till i kollektion');
}

export async function removeProductFromCollection(collectionId, productId) {
  const data = await shopifyGraphQL(
    `mutation RemoveFromCollection($id: ID!, $productIds: [ID!]!) {
      collectionRemoveProducts(id: $id, productIds: $productIds) {
        job { id }
        userErrors { field message }
      }
    }`,
    { id: collectionId, productIds: [productId] }
  );
  assertNoUserErrors(data.collectionRemoveProducts.userErrors, 'Kunde inte ta bort från kollektion');
}

/* ---------- Status ---------- */

export async function updateProductStatus(productId, status) {
  const data = await shopifyGraphQL(
    `mutation UpdateStatus($product: ProductUpdateInput!) {
      productUpdate(product: $product) {
        product { id status }
        userErrors { field message }
      }
    }`,
    { product: { id: productId, status } }
  );
  assertNoUserErrors(data.productUpdate.userErrors, 'Kunde inte ändra status');
}