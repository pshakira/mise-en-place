const CATEGORIES = ['Proteins','Vegetables','Dairy','Grains','Oils & Fats','Spices','Other'];

const InventoryPage = {
  data: [],
  suppliers: [],
  filters: { text: '', category: '', lowOnly: false },

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Inventory</h2><p>Units, yield, cost, nutrition &amp; allergens</p></div>
        <div class="flex gap-8">
          <button class="btn btn-ghost btn-sm" onclick="InventoryPage.exportCSV()">Export CSV</button>
          <button class="btn btn-primary" onclick="InventoryPage.openForm()">+ Add Item</button>
        </div>
      </div>
      <div class="card mb-18">
        <div class="flex gap-8" style="flex-wrap:wrap">
          <div class="searchbar" style="flex:1">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input placeholder="Search inventory..." oninput="InventoryPage.filter('text', this.value)">
          </div>
          <select style="width:150px" onchange="InventoryPage.filter('category', this.value)">
            <option value="">All Categories</option>
            ${CATEGORIES.map(c=>`<option>${c}</option>`).join('')}
          </select>
          <select style="width:140px" onchange="InventoryPage.filter('lowOnly', this.value==='1')">
            <option value="">All Stock</option><option value="1">Low Stock Only</option>
          </select>
        </div>
      </div>
      <div class="card">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr>
            <th>Item</th><th>Category</th><th class="num">Pack</th><th class="num">Price / pack</th>
            <th class="num">Price / unit</th><th class="num">IVA</th>
            <th class="num">Cost / recipe unit</th><th class="num">Yield</th>
            <th class="num">Stock</th><th class="num">Min</th>
            <th>Allergens</th><th></th>
          </tr></thead>
          <tbody id="inv-tbody"><tr><td colspan="12">${pageLoading()}</td></tr></tbody>
        </table></div>
      </div>
    </div>`;
  },

  async load() {
    try {
      [this.data, this.suppliers] = await Promise.all([API.getInventory(), API.getSuppliers()]);
      this.renderTable();
    } catch (e) { toast('Failed to load inventory: ' + e.message, 'error'); }
  },

  filter(key, val) { this.filters[key] = val; this.renderTable(); },

  filtered() {
    const text = String(this.filters.text || '').toLowerCase();
    return this.data.filter(i =>
      (!text || [i.name, i.category, i.sku].some(f => (f||'').toLowerCase().includes(text))) &&
      (!this.filters.category || i.category === this.filters.category) &&
      (!this.filters.lowOnly || i.low_stock)
    );
  },

  renderTable() {
    const rows = this.filtered();
    document.getElementById('inv-tbody').innerHTML = rows.length
      ? rows.map(i => {
          const allergens = allergenTags((i.allergens || []).slice(0, 3), 'font-size:9px;margin:1px');
          const more = (i.allergens || []).length > 3 ? `<span class="text-sm">+${i.allergens.length - 3}</span>` : '';
          const traces = (i.traces || []).length ? `<span class="text-sm" title="May contain: ${i.traces.join(', ')}"> ⚠${i.traces.length}</span>` : '';
          // Mirrors the sheet: pack size and pack price are what you type, the
          // price per unit is the formula. The badge says which writer set it.
          const pack = i.pack_quantity == null
            ? '<span class="text-sm">—</span>'
            : `${fmt(i.pack_quantity, 3).replace(/\.?0+$/, '')} ${i.purchase_unit}`;
          const packPrice = i.pack_price == null ? '<span class="text-sm">—</span>' : fmtEur(i.pack_price);
          const sourceTag = { invoice: 'from invoice', pack: 'derived', manual: 'entered' }[i.cost_source];

          return `<tr>
            <td class="strong">${i.name}${i.sku ? `<br><span class="text-sm">${i.sku}</span>` : ''}</td>
            <td><span class="tag tag-cat">${i.category || '—'}</span></td>
            <td class="num text-sm">${pack}<br><span class="text-sm">→ ${fmt(i.units_per_purchase, 0)} ${i.recipe_unit}</span></td>
            <td class="num">${packPrice}</td>
            <td class="num">${fmtEur(i.cost)}<span class="text-sm"> /${i.purchase_unit}</span>
                <br><span class="text-sm">${sourceTag}</span></td>
            <td class="num text-sm">${i.vat_rate == null ? '—' : fmt(i.vat_rate * 100, 0) + '%'}</td>
            <td class="num" title="Includes ${fmt(i.yield_percent,0)}% yield">${fmtUnitCost(i.cost_per_recipe_unit)}<span class="text-sm"> /${i.recipe_unit}</span></td>
            <td class="num text-sm">${fmt(i.yield_percent, 0)}%</td>
            <td class="num" style="color:${i.low_stock?'var(--red)':'var(--text)'};font-weight:${i.low_stock?600:400}">
              ${fmt(i.stock, 1)} ${i.recipe_unit}${i.low_stock?' ⚠':''}
            </td>
            <td class="num text-sm">${fmt(i.min_stock, 1)}</td>
            <td style="white-space:normal;max-width:130px">${allergens}${more}${traces}</td>
            <td>
              <button class="btn btn-ghost btn-sm" onclick="InventoryPage.openStock(${i.id})">Stock</button>
              <button class="btn btn-ghost btn-sm" onclick="InventoryPage.openForm(${i.id})">Edit</button>
              <button class="btn btn-danger btn-sm" onclick="InventoryPage.delete(${i.id})">Del</button>
            </td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="12" class="empty-state">No items found</td></tr>';
  },

  openForm(id) {
    const item = id ? this.data.find(i => i.id === id) : null;
    const supOpts = this.suppliers.map(s =>
      `<option value="${s.id}" ${item && String(item.supplier_id) === String(s.id) ? 'selected' : ''}>${s.name}</option>`).join('');

    openModal(`
      <h3>${item ? 'Edit Item' : 'Add Inventory Item'}</h3>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Item Name</label><input id="f-name" value="${item?.name||''}" placeholder="Chicken Breast"></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${optionsHTML(CATEGORIES, item?.category)}</select>
        </div>
        <div class="form-group"><label>Supplier</label>
          <select id="f-supplier"><option value="">— None —</option>${supOpts}</select>
        </div>
      </div>

      <hr class="divider">
      <p class="form-note">How you buy it vs. how you cook with it. One purchase unit
      equals the conversion below in recipe units — e.g. buy in <em>kg</em>, cook in
      <em>g</em>, conversion 1000.</p>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Purchase unit</label>
          <select id="f-purchase-unit">${optionsHTML(PURCHASE_UNITS, item?.purchase_unit || 'kg')}</select>
        </div>
        <div class="form-group"><label>Recipe unit</label>
          <select id="f-recipe-unit">${optionsHTML(RECIPE_UNITS, item?.recipe_unit || 'g')}</select>
        </div>
        <div class="form-group"><label>Recipe units per purchase unit</label>
          <input type="number" id="f-conversion" value="${item?.units_per_purchase ?? 1000}" step="0.001" min="0.001">
        </div>
      </div>
      <hr class="divider">
      <p class="form-note">Pricing, entered the way the Ingredients cost sheet does it:
      type the pack size and what the pack costs, and the price per unit is
      calculated — <em>price ÷ quantity</em>. Leave the pack fields empty to type a
      price per unit directly instead.</p>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Pack quantity</label>
          <input type="number" id="f-pack-qty" value="${item?.pack_quantity ?? ''}" step="0.001" min="0"
                 placeholder="e.g. 0.125" oninput="InventoryPage.onPackChange()">
          <span class="form-hint">Size of one pack, in purchase units.</span>
        </div>
        <div class="form-group"><label>Price per pack (€)</label>
          <input type="number" id="f-pack-price" value="${item?.pack_price ?? ''}" step="0.001" min="0"
                 placeholder="e.g. 0.83" oninput="InventoryPage.onPackChange()">
          <span class="form-hint">Net of IVA, as printed on the invoice.</span>
        </div>
        <div class="form-group"><label>Price per purchase unit (€)</label>
          <input type="number" id="f-cost" value="${item?.cost ?? 0}" step="0.0001">
          <span class="form-hint" id="f-cost-hint"></span>
        </div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>IVA %</label>
          <input type="number" id="f-vat" value="${item?.vat_rate == null ? '' : fmt(item.vat_rate * 100, 0)}"
                 step="0.1" min="0" max="100" placeholder="e.g. 6">
          <span class="form-hint">Recorded only — not applied to recipe costing.</span>
        </div>
        <div class="form-group"><label>Yield % (as-purchased → edible)</label>
          <input type="number" id="f-yield" value="${item?.yield_percent ?? 100}" step="1" min="1" max="100">
          <span class="form-hint">80% means 1 kg bought gives 800 g usable.</span>
        </div>
        <div class="form-group"><label>SKU / Ref</label><input id="f-sku" value="${item?.sku||''}" placeholder="Optional"></div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Min stock level (recipe units)</label>
          <input type="number" id="f-min-stock" value="${item?.min_stock ?? 0}" step="0.01">
        </div>
        <div class="form-group"><label>Current stock</label>
          <input value="${item ? fmt(item.stock, 2) + ' ' + item.recipe_unit : '0'}" disabled>
          <span class="form-hint">Set by stock movements, not edited here.</span>
        </div>
        <div class="form-group"><label>Last updated</label>
          <input value="${item?.updated_at ? fmtDate(item.updated_at) : '—'}" disabled>
          <span class="form-hint">Set automatically on save.</span>
        </div>
      </div>

      <hr class="divider">
      ${this.nutritionSection(item)}

      <hr class="divider">
      <p class="form-note">Allergens present (EU 14). These propagate automatically to every recipe using this item.</p>
      ${allergenCheckboxesHTML(item?.allergens || [], 'allergens')}
      <p class="form-note" style="margin-top:14px">May contain (cross-contamination traces).</p>
      ${allergenCheckboxesHTML(item?.traces || [], 'traces')}

      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="InventoryPage.save(${id||'null'})">Save Item</button>
      </div>`, { wide: true });

    // Set the derived-vs-typed state for the values just loaded.
    this.onPackChange();
  },

  // Nutrition is six fields that most items never need — an ingredient can be
  // costed without any of them — so the section is collapsed rather than sitting
  // between pricing and allergens demanding attention.
  //
  // <details> rather than a JS toggle: it collapses without script, is keyboard
  // operable, and browser find-in-page can still open it.
  //
  // Opened by default when the item already has values, so editing never hides
  // data that is actually there.
  nutritionSection(item) {
    const FIELDS = [
      ['f-cal', 'Calories (kcal)', 'cal'],
      ['f-protein', 'Protein (g)', 'protein'],
      ['f-carbs', 'Carbohydrates (g)', 'carbs'],
      ['f-fat', 'Fat (g)', 'fat'],
      ['f-fiber', 'Fiber (g)', 'fiber'],
      ['f-sodium', 'Sodium (mg)', 'sodium'],
    ];

    const entered = FIELDS.filter(([, , key]) => parseFloat(item?.[key]) > 0).length;
    // Left blank rather than pre-filled with 0, so an untouched field reads as
    // "not entered" instead of as a measured zero.
    const input = ([id, label, key]) => `
      <div class="form-group"><label>${label}</label>
        <input type="number" id="${id}" step="0.01" placeholder="0"
               value="${parseFloat(item?.[key]) > 0 ? item[key] : ''}"></div>`;

    return `
      <details class="collapse" ${entered ? 'open' : ''}>
        <summary>
          <span>Nutritional values <span class="text-sm">— optional</span></span>
          <span class="collapse-badge">${entered
            ? `${entered} of 6 set`
            : 'none yet'}</span>
        </summary>
        <div class="collapse-body">
          <p class="form-note">Per 100 recipe units, for the edible portion. Leave blank
          if you don't have them — an item is costed without these, and you can add
          them later. Blank counts as zero in recipe nutrition totals.</p>
          <div class="form-row form-row-3 mb-14">${FIELDS.slice(0, 3).map(input).join('')}</div>
          <div class="form-row form-row-3">${FIELDS.slice(3).map(input).join('')}</div>
        </div>
      </details>`;
  },

  // The sheet's Price/kg column is a formula in most rows and a hand-typed number
  // in the rest. Same here: fill both pack fields and the price per unit is
  // calculated and locked; leave either empty and you can type it yourself.
  onPackChange() {
    const qty = parseFloat(document.getElementById('f-pack-qty').value);
    const price = parseFloat(document.getElementById('f-pack-price').value);
    const costEl = document.getElementById('f-cost');
    const hintEl = document.getElementById('f-cost-hint');
    const derivable = Number.isFinite(qty) && qty > 0 && Number.isFinite(price);

    costEl.disabled = derivable;
    if (derivable) {
      costEl.value = (price / qty).toFixed(4);
      hintEl.textContent = `Calculated: ${fmtEur(price)} ÷ ${qty} = ${fmtEur(price / qty)} per unit.`;
    } else {
      hintEl.textContent = 'Typed directly. Fill both pack fields to calculate it instead.';
    }
  },

  async save(id) {
    const vatPercent = document.getElementById('f-vat').value;
    const packQty = document.getElementById('f-pack-qty').value;
    const packPrice = document.getElementById('f-pack-price').value;

    const data = {
      name: document.getElementById('f-name').value,
      category: document.getElementById('f-category').value,
      purchase_unit: document.getElementById('f-purchase-unit').value,
      recipe_unit: document.getElementById('f-recipe-unit').value,
      units_per_purchase: parseFloat(document.getElementById('f-conversion').value) || 1,
      yield_percent: parseFloat(document.getElementById('f-yield').value) || 100,
      min_stock: parseFloat(document.getElementById('f-min-stock').value) || 0,
      cost: parseFloat(document.getElementById('f-cost').value) || 0,
      pack_quantity: packQty === '' ? null : parseFloat(packQty),
      pack_price: packPrice === '' ? null : parseFloat(packPrice),
      // Sent as a fraction so the server never has to guess whether 6 means 6%
      // or 600%. Its own normalisation stays for imports from the sheet.
      vat_rate: vatPercent === '' ? null : parseFloat(vatPercent) / 100,
      sku: document.getElementById('f-sku').value,
      supplier_id: document.getElementById('f-supplier').value || null,
      cal: parseFloat(document.getElementById('f-cal').value) || 0,
      protein: parseFloat(document.getElementById('f-protein').value) || 0,
      carbs: parseFloat(document.getElementById('f-carbs').value) || 0,
      fat: parseFloat(document.getElementById('f-fat').value) || 0,
      fiber: parseFloat(document.getElementById('f-fiber').value) || 0,
      sodium: parseFloat(document.getElementById('f-sodium').value) || 0,
      allergens: getCheckedAllergens('allergens'),
      traces: getCheckedAllergens('traces'),
    };
    if (!data.name.trim()) return toast('Item name is required', 'error');
    try {
      if (id) {
        const updated = await API.updateItem(id, data);
        this.data = this.data.map(i => i.id === id ? updated : i);
      } else {
        this.data.push(await API.createItem(data));
        this.data.sort((a, b) => a.name.localeCompare(b.name));
      }
      closeModal(); this.renderTable();
      toast(id ? 'Item updated' : 'Item created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  // Stock changes only ever go through the ledger, so this is a movement form
  // plus the history that produced the current level.
  async openStock(id) {
    const item = this.data.find(i => i.id === id);
    let movements = [];
    try { movements = await API.getMovements(id); }
    catch (e) { toast('Could not load movements: ' + e.message, 'error'); }

    openModal(`
      <h3>${item.name} — Stock</h3>
      <div class="card-sm mb-14">
        <div class="stat-label">Current level</div>
        <div style="font-size:20px;font-family:var(--mono)">
          ${fmt(item.stock, 2)} <span class="text-sm">${item.recipe_unit}</span>
        </div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Movement</label>
          <select id="f-kind" onchange="InventoryPage.onKindChange()">
            <option value="prep">Prep (use)</option>
            <option value="waste">Waste</option>
            <option value="delivery">Delivery (no invoice)</option>
            <option value="stocktake">Stocktake (count)</option>
          </select>
        </div>
        <div class="form-group"><label id="f-qty-label">Quantity (${item.recipe_unit})</label>
          <input type="number" id="f-qty" step="0.01" placeholder="0">
        </div>
        <div class="form-group"><label>Date</label>
          <input type="date" id="f-occurred" value="${new Date().toISOString().slice(0,10)}">
        </div>
      </div>
      <div class="form-group mb-14"><label>Note</label>
        <input id="f-note" placeholder="Optional — why did this move?">
      </div>
      <p class="form-note">Prep and waste always reduce stock; the sign is applied for you.
      A stocktake records the correction between your count and the ledger.</p>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Close</button>
        <button class="btn btn-primary" onclick="InventoryPage.saveMovement(${id})">Record</button>
      </div>

      <hr class="divider">
      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">History</p>
      <div class="tbl-wrap"><table class="nutr-table">
        <thead><tr><th>Date</th><th>Kind</th><th>Change</th><th>Note</th></tr></thead>
        <tbody>${movements.length ? movements.map(m => `<tr>
          <td>${fmtDate(m.occurred_at)}</td>
          <td><span class="tag tag-cat">${m.kind}</span></td>
          <td style="color:${parseFloat(m.qty) < 0 ? 'var(--red)' : 'var(--green)'}">
            ${parseFloat(m.qty) > 0 ? '+' : ''}${fmt(m.qty, 2)} ${m.recipe_unit}
          </td>
          <td style="white-space:normal">${m.note || '—'}</td>
        </tr>`).join('') : '<tr><td colspan="4" class="empty-state">No movements yet</td></tr>'}</tbody>
      </table></div>
    `, { wide: true });
  },

  onKindChange() {
    const kind = document.getElementById('f-kind').value;
    const label = document.getElementById('f-qty-label');
    label.textContent = kind === 'stocktake' ? 'Counted level' : 'Quantity';
  },

  async saveMovement(id) {
    const kind = document.getElementById('f-kind').value;
    const value = parseFloat(document.getElementById('f-qty').value);
    if (!Number.isFinite(value)) return toast('Enter a quantity', 'error');

    const body = {
      item_id: id,
      kind,
      note: document.getElementById('f-note').value || null,
      occurred_at: document.getElementById('f-occurred').value || null,
    };
    if (kind === 'stocktake') body.counted = value; else body.qty = value;

    try {
      const result = await API.createMovement(body);
      this.data = this.data.map(i => i.id === id ? { ...i, stock: result.stock, low_stock: parseFloat(result.stock) <= parseFloat(i.min_stock) } : i);
      closeModal(); this.renderTable();
      toast('Movement recorded');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this inventory item?')) return;
    try {
      await API.deleteItem(id);
      this.data = this.data.filter(i => i.id !== id);
      this.renderTable(); toast('Item deleted');
    } catch (e) { toast(e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Name','Category','Pack quantity','Purchase unit','Price per pack',
       'Price per purchase unit','Price source','IVA %','Recipe unit',
       'Units per purchase','Yield %','Cost per recipe unit','Stock','Min stock',
       'Cal/100','Protein','Carbs','Fat','Fiber','Sodium','Allergens','May contain',
       'Last updated'],
      this.data.map(i => [i.name, i.category, i.pack_quantity, i.purchase_unit,
        i.pack_price, i.cost, i.cost_source,
        i.vat_rate == null ? '' : fmt(i.vat_rate * 100, 1), i.recipe_unit,
        i.units_per_purchase, i.yield_percent, fmt(i.cost_per_recipe_unit, 4),
        i.stock, i.min_stock, i.cal, i.protein, i.carbs, i.fat, i.fiber, i.sodium,
        (i.allergens||[]).join('; '), (i.traces||[]).join('; '), fmtDate(i.updated_at)])
    );
    downloadCSV(csv, 'inventory.csv');
    toast('Inventory exported');
  }
};
