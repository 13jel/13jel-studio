import { layout, escapeHtml, swatches } from './layout.js';

const STATUS_LABELS = { ACTIVE: 'Aktiv', DRAFT: 'Utkast', ARCHIVED: 'Arkiverad' };

function formatPrice(product) {
  const format = (amount) =>
    new Intl.NumberFormat('sv-SE', { style: 'currency', currency: product.currency }).format(amount);
  return product.priceMin === product.priceMax
    ? format(product.priceMin)
    : `${format(product.priceMin)} – ${format(product.priceMax)}`;
}

function renderRow(product) {
  const search = [
    product.title,
    product.status,
    ...product.tags,
    ...product.families,
    ...product.collections.map((c) => c.title),
  ]
    .join(' ')
    .toLowerCase();

  return `
    <tr data-search="${escapeHtml(search)}">
      <td><input type="checkbox" name="products" value="${escapeHtml(product.id)}" aria-label="Välj ${escapeHtml(product.title)}"></td>
      <td>${product.imageUrl ? `<img class="thumb" src="${escapeHtml(product.imageUrl)}" alt="" loading="lazy">` : ''}</td>
      <td>
        <strong>${escapeHtml(product.title)}</strong>
        <div class="muted">${product.collections.map((c) => escapeHtml(c.title)).join(', ')}</div>
      </td>
      <td>${STATUS_LABELS[product.status] ?? escapeHtml(product.status)}</td>
      <td class="nowrap">${formatPrice(product)}</td>
      <td class="muted">${escapeHtml(product.tags.join(', '))}</td>
      <td>${swatches(product.palette)}</td>
      <td class="muted">${escapeHtml(product.families.join(', '))}</td>
    </tr>`;
}

export function renderBatchPage({ products, actions, context, error = '' }) {
  const actionOptions = actions
    .map((action) => `<option value="${action.id}">${escapeHtml(action.label)}</option>`)
    .join('');

  const actionFields = actions
    .map(
      (action) => `
      <fieldset data-action-fields="${action.id}">
        <p class="muted">${escapeHtml(action.description)}</p>
        ${action.renderFields(context)}
      </fieldset>`
    )
    .join('');

  const body = `
    <h1>Batch</h1>
    <p class="muted">Välj mönster, välj åtgärd och ställ in hur den ska köras. Du får se alla ändringar innan något sparas.</p>

    <form method="post" action="/batch/preview" data-batch-form>
      <h2>1. Välj mönster</h2>

      <div class="toolbar">
        <label>Filtrera listan
          <input type="search" data-filter placeholder="Namn, tagg, kollektion, färg…">
        </label>
        <label class="checkbox">
          <input type="checkbox" data-select-all> Välj alla synliga
        </label>
        <strong data-count>0 valda</strong>
      </div>

      <table>
        <thead>
          <tr>
            <th></th>
            <th>Bild</th>
            <th>Mönster</th>
            <th>Status</th>
            <th>Pris</th>
            <th>Taggar</th>
            <th>Palett</th>
            <th>Färgfamiljer</th>
          </tr>
        </thead>
        <tbody>${products.map(renderRow).join('')}</tbody>
      </table>

      <h2>2. Välj åtgärd och hur den ska köras</h2>

      <div class="panel">
        <label>Åtgärd
          <select name="action">${actionOptions}</select>
        </label>
        ${actionFields}
      </div>

      <h2>3. Förhandsgranska</h2>

      <p class="error-message" data-error>${escapeHtml(error)}</p>
      <button type="submit">Förhandsgranska</button>
    </form>

    <script>
      (() => {
        const form = document.querySelector('[data-batch-form]');
        const boxes = () => [...form.querySelectorAll('input[name="products"]')];
        const visibleBoxes = () => boxes().filter((box) => !box.closest('tr').hidden);
        const counter = form.querySelector('[data-count]');
        const selectAll = form.querySelector('[data-select-all]');
        const errorBox = form.querySelector('[data-error]');
        const actionSelect = form.querySelector('[name="action"]');

        const updateCount = () => {
          counter.textContent = boxes().filter((box) => box.checked).length + ' valda';
        };

        selectAll.addEventListener('change', () => {
          visibleBoxes().forEach((box) => { box.checked = selectAll.checked; });
          updateCount();
        });

        form.addEventListener('change', (event) => {
          if (event.target.name === 'products') updateCount();
        });

        form.querySelector('[data-filter]').addEventListener('input', (event) => {
          const term = event.target.value.toLowerCase().trim();
          boxes().forEach((box) => {
            const row = box.closest('tr');
            row.hidden = term !== '' && !row.dataset.search.includes(term);
          });
        });

        // Visa bara fälten för vald åtgärd (dolda fieldsets skickas inte med)
        const showFields = () => {
          form.querySelectorAll('[data-action-fields]').forEach((fieldset) => {
            const active = fieldset.dataset.actionFields === actionSelect.value;
            fieldset.hidden = !active;
            fieldset.disabled = !active;
          });
        };
        actionSelect.addEventListener('change', showFields);
        showFields();

        form.addEventListener('submit', (event) => {
          if (!boxes().some((box) => box.checked)) {
            event.preventDefault();
            errorBox.textContent = 'Välj minst ett mönster.';
          }
        });
      })();
    </script>
  `;

  return layout({ title: 'Batch', active: 'batch', body });
}