import { extractPalette } from '../palette.js';
import {
  setProductPalette,
  listManualCollections,
  updateVariantPrices,
  addProductTags,
  removeProductTags,
  addProductToCollection,
  removeProductFromCollection,
  updateProductStatus,
} from '../products.js';
import { escapeHtml } from '../views/layout.js';

/**
 * Fel i formuläret – visas för administratören istället för som serverfel.
 */
export class ValidationError extends Error {}

const LICENSES = ['Personlig', 'Kommersiell', 'Utökad'];
const STATUS_LABELS = { ACTIVE: 'Aktiv', DRAFT: 'Utkast', ARCHIVED: 'Arkiverad' };

/* ---------- Hjälpfunktioner ---------- */

const kr = (amount) =>
  `${Number(amount).toLocaleString('sv-SE', { maximumFractionDigits: 2 })} kr`;

const parseTagList = (value = '') =>
  [...new Set(String(value).split(',').map((tag) => tag.trim()).filter(Boolean))];

const parseNumber = (value) => parseFloat(String(value ?? '').replace(',', '.'));

const listText = (items, empty = '–') => (items.length ? items.join(', ') : empty);

function computePrice(oldPrice, mode, value) {
  switch (mode) {
    case 'increase_percent': return oldPrice * (1 + value / 100);
    case 'decrease_percent': return oldPrice * (1 - value / 100);
    case 'increase_amount': return oldPrice + value;
    case 'decrease_amount': return oldPrice - value;
    case 'set': return value;
    default: return oldPrice;
  }
}

function roundPrice(price, rounding) {
  const value = Math.max(0, price);

  if (rounding === 'whole') return Math.round(value);

  if (rounding === 'nine') {
    // Närmaste pris som slutar på 9, t.ex. 82 → 79 och 87 → 89
    const up = Math.floor(value / 10) * 10 + 9;
    const down = up - 10;
    return down < 0 || Math.abs(up - value) <= Math.abs(value - down) ? up : down;
  }

  return Math.round(value * 100) / 100;
}

/**
 * Data som åtgärderna behöver utöver produkterna.
 */
export async function loadContext() {
  return {
    collections: await listManualCollections(),
  };
}

/* ---------- Åtgärder ---------- */
/*
 * Varje åtgärd har:
 *  - renderFields(context)       formulärfält för "hur" åtgärden ska köras
 *  - parseParams(body, context)  läser och validerar fälten
 *  - plan(product, params, ctx)  räknar ut ändringen UTAN att spara
 *                                → { skip } eller { before, after, beforeText, afterText, ... }
 *  - execute(product, plan, ...) sparar ändringen i Shopify
 */

export const actions = [
  /* ----- Pris ----- */
  {
    id: 'update_price',
    label: 'Ändra pris',
    description: 'Justera priset på en eller alla licenstyper för valda mönster.',
    logAction: 'price.updated',

    renderFields: () => `
      <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.5rem;">
        <label>Licens
          <select name="price_license">
            <option value="all">Alla licenser</option>
            ${LICENSES.map((license) => `<option value="${license}">${license}</option>`).join('')}
          </select>
        </label>
        <label>Ändring
          <select name="price_mode">
            <option value="increase_percent">Höj med %</option>
            <option value="decrease_percent">Sänk med %</option>
            <option value="increase_amount">Höj med kr</option>
            <option value="decrease_amount">Sänk med kr</option>
            <option value="set">Sätt nytt pris (kr)</option>
          </select>
        </label>
        <label>Värde
          <input type="text" inputmode="decimal" name="price_value" placeholder="t.ex. 10">
        </label>
        <label>Avrundning
          <select name="price_rounding">
            <option value="nine">Slutar på 9 (79, 249)</option>
            <option value="whole">Hela kronor</option>
            <option value="none">Ingen</option>
          </select>
        </label>
      </div>
    `,

    parseParams(body) {
      const modes = ['increase_percent', 'decrease_percent', 'increase_amount', 'decrease_amount', 'set'];
      const roundings = ['nine', 'whole', 'none'];
      const license = String(body.price_license ?? 'all');
      const mode = String(body.price_mode ?? '');
      const rounding = String(body.price_rounding ?? 'nine');
      const value = parseNumber(body.price_value);

      if (license !== 'all' && !LICENSES.includes(license)) throw new ValidationError('Ogiltig licens.');
      if (!modes.includes(mode)) throw new ValidationError('Välj typ av prisändring.');
      if (!roundings.includes(rounding)) throw new ValidationError('Ogiltig avrundning.');
      if (!Number.isFinite(value) || value < 0) throw new ValidationError('Ange ett värde som är 0 eller högre.');
      if (mode === 'decrease_percent' && value > 100) throw new ValidationError('Det går inte att sänka med mer än 100 %.');

      return { license, mode, value, rounding };
    },

    plan(product, params) {
      const changes = product.variants
        .filter((variant) => params.license === 'all' || variant.title === params.license)
        .map((variant) => {
          const oldPrice = Number(variant.price);
          const newPrice = roundPrice(computePrice(oldPrice, params.mode, params.value), params.rounding);
          return { id: variant.id, title: variant.title, oldPrice, newPrice };
        })
        .filter((change) => change.newPrice !== change.oldPrice);

      if (!changes.length) {
        return {
          skip: params.license === 'all'
            ? 'Priset blir oförändrat'
            : `Ingen ändring för licensen ${params.license}`,
        };
      }

      return {
        changes,
        before: Object.fromEntries(changes.map((c) => [c.title, c.oldPrice])),
        after: Object.fromEntries(changes.map((c) => [c.title, c.newPrice])),
        beforeText: changes.map((c) => `${c.title} ${kr(c.oldPrice)}`).join(' · '),
        afterText: changes.map((c) => `${c.title} ${kr(c.newPrice)}`).join(' · '),
      };
    },

    async execute(product, plan) {
      await updateVariantPrices(
        product.id,
        plan.changes.map((c) => ({ id: c.id, price: c.newPrice }))
      );
      return { message: plan.afterText };
    },
  },

  /* ----- Taggar ----- */
  {
    id: 'update_tags',
    label: 'Taggar',
    description:
      'Lägg till och/eller ta bort taggar. Taggar styr också dina automatiska kollektioner – lägg till "höst" så hamnar mönstret i Höst.',
    logAction: 'tags.updated',

    renderFields: () => `
      <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.5rem;">
        <label>Lägg till (kommaseparerat)
          <input type="text" name="tags_add" placeholder="höst, nyhet">
        </label>
        <label>Ta bort (kommaseparerat)
          <input type="text" name="tags_remove" placeholder="sommar">
        </label>
      </div>
    `,

    parseParams(body) {
      const add = parseTagList(body.tags_add);
      const remove = parseTagList(body.tags_remove);
      if (!add.length && !remove.length) {
        throw new ValidationError('Ange minst en tagg att lägga till eller ta bort.');
      }
      return { add, remove };
    },

    plan(product, params) {
      const current = product.tags.map((tag) => tag.toLowerCase());
      const removeLower = params.remove.map((tag) => tag.toLowerCase());

      const toAdd = params.add.filter((tag) => !current.includes(tag.toLowerCase()));
      const toRemove = product.tags.filter((tag) => removeLower.includes(tag.toLowerCase()));

      if (!toAdd.length && !toRemove.length) {
        return { skip: 'Taggarna är redan som valt' };
      }

      const newTags = [...product.tags.filter((tag) => !toRemove.includes(tag)), ...toAdd];

      return {
        toAdd,
        toRemove,
        before: { tags: product.tags },
        after: { tags: newTags },
        beforeText: listText(product.tags),
        afterText: listText(newTags),
      };
    },

    async execute(product, plan) {
      if (plan.toAdd.length) await addProductTags(product.id, plan.toAdd);
      if (plan.toRemove.length) await removeProductTags(product.id, plan.toRemove);

      const parts = [];
      if (plan.toAdd.length) parts.push(`+ ${plan.toAdd.join(', ')}`);
      if (plan.toRemove.length) parts.push(`− ${plan.toRemove.join(', ')}`);
      return { message: parts.join('  ') };
    },
  },

  /* ----- Kollektion ----- */
  {
    id: 'update_collection',
    label: 'Kollektion',
    description:
      'Lägg till, ta bort eller flytta mönster mellan manuella kollektioner. "Flytta" tar bort mönstret från andra manuella kollektioner.',
    logAction: 'collection.updated',

    renderFields: (context) => {
      if (!context.collections.length) {
        return `<p class="error-message">Det finns inga manuella kollektioner. Skapa en under Produkter → Kollektioner (välj Manuell).</p>`;
      }
      return `
        <div style="display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.5rem;">
          <label>Hur
            <select name="collection_mode">
              <option value="add">Lägg till i</option>
              <option value="move">Flytta till</option>
              <option value="remove">Ta bort från</option>
            </select>
          </label>
          <label>Kollektion
            <select name="collection_id">
              ${context.collections
                .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.title)}</option>`)
                .join('')}
            </select>
          </label>
        </div>
      `;
    },

    parseParams(body, context) {
      const mode = String(body.collection_mode ?? '');
      const collectionId = String(body.collection_id ?? '');

      if (!['add', 'move', 'remove'].includes(mode)) throw new ValidationError('Välj hur kollektionen ska ändras.');
      if (!context.collections.some((c) => c.id === collectionId)) throw new ValidationError('Välj en manuell kollektion.');

      return { mode, collectionId };
    },

    plan(product, params, context) {
      const target = context.collections.find((c) => c.id === params.collectionId);
      if (!target) return { skip: 'Kollektionen finns inte längre' };

      const manualIds = new Set(context.collections.map((c) => c.id));
      const current = product.collections.filter((c) => manualIds.has(c.id));
      const inTarget = current.some((c) => c.id === target.id);

      let add = false;
      let removeFrom = [];

      if (params.mode === 'add') {
        if (inTarget) return { skip: `Ligger redan i ${target.title}` };
        add = true;
      }

      if (params.mode === 'remove') {
        if (!inTarget) return { skip: `Ligger inte i ${target.title}` };
        removeFrom = [target];
      }

      if (params.mode === 'move') {
        add = !inTarget;
        removeFrom = current.filter((c) => c.id !== target.id);
        if (!add && !removeFrom.length) return { skip: `Ligger redan bara i ${target.title}` };
      }

      const after = current.filter((c) => !removeFrom.some((r) => r.id === c.id));
      if (add) after.push(target);

      return {
        add,
        target,
        removeFrom,
        before: { collections: current.map((c) => c.title) },
        after: { collections: after.map((c) => c.title) },
        beforeText: listText(current.map((c) => c.title), 'Ingen manuell kollektion'),
        afterText: listText(after.map((c) => c.title), 'Ingen manuell kollektion'),
      };
    },

    async execute(product, plan) {
      if (plan.add) await addProductToCollection(plan.target.id, product.id);
      for (const collection of plan.removeFrom) {
        await removeProductFromCollection(collection.id, product.id);
      }
      return { message: plan.afterText };
    },
  },

  /* ----- Status ----- */
  {
    id: 'update_status',
    label: 'Status',
    description: 'Publicera, gör till utkast eller arkivera valda mönster.',
    logAction: 'status.updated',

    renderFields: () => `
      <label style="margin-top: 0.5rem;">Ny status
        <select name="status_value">
          ${Object.entries(STATUS_LABELS)
            .map(([value, label]) => `<option value="${value}">${label}</option>`)
            .join('')}
        </select>
      </label>
    `,

    parseParams(body) {
      const status = String(body.status_value ?? '');
      if (!STATUS_LABELS[status]) throw new ValidationError('Välj en status.');
      return { status };
    },

    plan(product, params) {
      if (product.status === params.status) {
        return { skip: `Är redan ${STATUS_LABELS[params.status].toLowerCase()}` };
      }
      return {
        before: { status: product.status },
        after: { status: params.status },
        beforeText: STATUS_LABELS[product.status] ?? product.status,
        afterText: STATUS_LABELS[params.status],
      };
    },

    async execute(product, plan, params) {
      await updateProductStatus(product.id, params.status);
      return { message: `${plan.beforeText} → ${plan.afterText}` };
    },
  },

  /* ----- Palett ----- */
  {
    id: 'extract_palette',
    label: 'Extrahera färgpalett',
    description:
      'Läser mönsterbilden, plockar ut de fem dominanta färgerna och sparar dem som metafält (palett, dominant färg och färgfamiljer).',
    logAction: 'palette.extracted',

    renderFields: () => `
      <label class="checkbox" style="margin-top: 0.5rem;">
        <input type="checkbox" name="palette_overwrite" value="1">
        Skriv över mönster som redan har en palett
      </label>
    `,

    parseParams: (body) => ({
      overwrite: body.palette_overwrite === '1',
    }),

    plan(product, params) {
      if (product.palette.length && !params.overwrite) return { skip: 'Har redan en palett' };
      if (!product.imageUrl) return { skip: 'Mönstret saknar bild' };

      return {
        before: {
          palette: product.palette,
          dominant_color: product.dominant,
          color_families: product.families,
        },
        beforeColors: product.palette,
        beforeText: product.palette.length ? '' : 'Ingen palett',
        afterText: 'Ny palett räknas fram från bilden',
      };
    },

    async execute(product) {
      const result = await extractPalette(product.imageUrl);
      await setProductPalette(product.id, result, product.mediaId);
      
      return {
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