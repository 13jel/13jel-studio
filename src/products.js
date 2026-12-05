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
    preview { image { url(transform: { maxWidth: 400 }) } }
  }
  palette: metafield(namespace: "custom", key: "palette") { value }
  dominant: metafield(namespace: "custom", key: "dominant_color") { value }
  families: metafield(namespace: "custom", key: "color_families") { value }
  variants(first: 10) {
    nodes { id title sku price }
  }
  collections(first: 10) {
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
    priceMin: Number(node.priceRangeV2.minVariantPrice.amount),
    priceMax: Number(node.priceRangeV2.maxVariantPrice.amount),
    currency: node.priceRangeV2.minVariantPrice.currencyCode,
    palette: parseList(node.palette),
    dominant: node.dominant?.value ?? null,
    families: parseList(node.families),
    variants: node.variants.nodes,
    collections: node.collections.nodes,
  };
}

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
 * Sparar palett, dominant färg och färgfamiljer som metafält.
 */
export async function setProductPalette(productId, { colors, dominant, families }) {
  const data = await shopifyGraphQL(
    `mutation SetPalette($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields { key value }
        userErrors { field message }
      }
    }`,
    {
      metafields: [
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
      ],
    }
  );

  const { userErrors } = data.metafieldsSet;
  if (userErrors.length) {
    throw new Error(`Kunde inte spara palett: ${userErrors.map((e) => e.message).join(', ')}`);
  }
}