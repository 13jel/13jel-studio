import { extractPalette } from '../palette.js';
import { setProductPalette } from '../products.js';

export const actions = [
  {
    id: 'extract_palette',
    label: 'Extrahera färgpalett',
    description:
      'Läser mönsterbilden, plockar ut de fem dominanta färgerna och sparar dem som metafält (palett, dominant färg och färgfamiljer).',
    logAction: 'palette.extracted',

    renderFields: () => `
      <label class="checkbox">
        <input type="checkbox" name="palette_overwrite" value="1">
        Skriv över mönster som redan har en palett
      </label>
    `,

    parseParams: (body) => ({
      overwrite: body.palette_overwrite === '1',
    }),

    async apply(product, params) {
      if (product.palette.length && !params.overwrite) {
        return { skipped: true, message: 'Har redan en palett' };
      }

      if (!product.imageUrl) {
        throw new Error('Mönstret saknar bild');
      }

      const result = await extractPalette(product.imageUrl);
      await setProductPalette(product.id, result);

      return {
        before: {
          palette: product.palette,
          dominant_color: product.dominant,
          color_families: product.families,
        },
        after: {
          palette: result.colors.map((c) => c.hex),
          dominant_color: result.dominant,
          color_families: result.families,
          shares: result.colors.map((c) => `${c.hex} ${Math.round(c.share * 100)} %`),
        },
        preview: result.colors.map((c) => c.hex),
        message: `${result.colors.length} färger · ${result.families.join(', ')}`,
      };
    },
  },
];

export function getAction(id) {
  return actions.find((action) => action.id === id);
}