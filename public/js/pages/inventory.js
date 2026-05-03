const InventoryPage = {
  data: [],
  suppliers: [],
  filters: { text: '', category: '', lowOnly: false },

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Inventory</h2><p>Stock levels, costs, nutrition &amp; allergens</p></div>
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
            ${['Proteins','Vegetables','Dairy','Grains','Oils & Fats','Spices','Other'].map(c=>`<option>${c}</option>`).join('')}
          </select>
          <select style="width:140px" onchange="InventoryPage.filter('lowOnly', this.value==='1')">
            <option value="">All Stock</option><option value="1">Low Stock Only</option>
          </select>
        </div>
      </div>
      <div class="card">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Item</th><th>Category</th><th>Unit</th><th>Stock</th><th>Min</th><th>Cost/Unit</th><th>Cal/100g</th><th>Protein</th><th>Carbs</th><th>Fat</th><th>Allergens</th><th></th></tr></thead>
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
    return this.data.filter(i =>
      (!this.filters.text || [i.name, i.category, i.sku].some(f => (f||'').toLowerCase().includes(this.filters.text.toLowerCase()))) &&
      (!this.filters.category || i.category === this.filters.category) &&
      (!this.filters.lowOnly || parseFloat(i.stock) <= parseFloat(i.min_stock))
    );
  },

  renderTable() {
    const rows = this.filtered();
    document.getElementById('inv-tbody').innerHTML = rows.length
      ? rows.map(i => {
          const low = parseFloat(i.stock) <= parseFloat(i.min_stock);
          const allergens = (i.allergens || []).slice(0, 3).map(a => `<span class="tag tag-allergen" style="font-size:9px;margin:1px">${a}</span>`).join('');
          const more = (i.allergens || []).length > 3 ? `<span class="text-sm">+${i.allergens.length - 3}</span>` : '';
          return `<tr>
            <td class="strong">${i.name}${i.sku ? `<br><span class="text-sm">${i.sku}</span>` : ''}</td>
            <td><span class="tag tag-cat">${i.category}</span></td>
            <td class="text-sm">${i.unit}</td>
            <td style="color:${low?'var(--red)':'var(--text)'};font-weight:${low?600:400}">${i.stock}${low?' ⚠':''}</td>
            <td class="text-sm">${i.min_stock}</td>
            <td>${fmtEur(i.cost)}</td>
            <td>${i.cal || 0}</td>
            <td>${i.protein || 0}g</td>
            <td>${i.carbs || 0}g</td>
            <td>${i.fat || 0}g</td>
            <td style="white-space:normal;max-width:120px">${allergens}${more}</td>
            <td>
              <button class="btn btn-ghost btn-sm" onclick="InventoryPage.openForm(${i.id})">Edit</button>
              <button class="btn btn-danger btn-sm" onclick="InventoryPage.delete(${i.id})">Del</button>
            </td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="12" class="empty-state">No items found</td></tr>';
  },

  openForm(id) {
    const item = id ? this.data.find(i => i.id === id) : null;
    const supOpts = this.suppliers.map(s => `<option value="${s.id}" ${item?.supplier_id==s.id?'selected':''}>${s.name}</option>`).join('');

    openModal(`
      <h3>${item ? 'Edit Item' : 'Add Inventory Item'}</h3>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Item Name</label><input id="f-name" value="${item?.name||''}" placeholder="Chicken Breast"></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${['Proteins','Vegetables','Dairy','Grains','Oils & Fats','Spices','Other'].map(c=>`<option ${item?.category===c?'selected':''}>${c}</option>`).join('')}</select>
        </div>
        <div class="form-group"><label>Supplier</label>
          <select id="f-supplier"><option value="">— None —</option>${supOpts}</select>
        </div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Unit</label>
          <select id="f-unit">${['kg','g','L','mL','units','portions'].map(u=>`<option ${item?.unit===u?'selected':''}>${u}</option>`).join('')}</select>
        </div>
        <div class="form-group"><label>Current Stock</label><input type="number" id="f-stock" value="${item?.stock||0}" step="0.01"></div>
        <div class="form-group"><label>Min Stock Level</label><input type="number" id="f-min-stock" value="${item?.min_stock||0}" step="0.01"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Cost per Unit (€)</label><input type="number" id="f-cost" value="${item?.cost||0}" step="0.01"></div>
        <div class="form-group"><label>SKU / Ref</label><input id="f-sku" value="${item?.sku||''}" placeholder="Optional"></div>
      </div>
      <hr class="divider">
      <p style="font-size:12px;color:var(--text3);margin-bottom:12px">Nutritional values per 100g or 100mL</p>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Calories (kcal)</label><input type="number" id="f-cal" value="${item?.cal||0}"></div>
        <div class="form-group"><label>Protein (g)</label><input type="number" id="f-protein" value="${item?.protein||0}"></div>
        <div class="form-group"><label>Carbohydrates (g)</label><input type="number" id="f-carbs" value="${item?.carbs||0}"></div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Fat (g)</label><input type="number" id="f-fat" value="${item?.fat||0}"></div>
        <div class="form-group"><label>Fiber (g)</label><input type="number" id="f-fiber" value="${item?.fiber||0}"></div>
        <div class="form-group"><label>Sodium (mg)</label><input type="number" id="f-sodium" value="${item?.sodium||0}"></div>
      </div>
      <hr class="divider">
      <p style="font-size:12px;color:var(--text3);margin-bottom:10px">Allergens (EU 14)</p>
      ${allergenCheckboxesHTML(item?.allergens || [])}
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="InventoryPage.save(${id||'null'})">Save Item</button>
      </div>`, { wide: true });
  },

  async save(id) {
    const data = {
      name: document.getElementById('f-name').value,
      category: document.getElementById('f-category').value,
      unit: document.getElementById('f-unit').value,
      stock: parseFloat(document.getElementById('f-stock').value) || 0,
      min_stock: parseFloat(document.getElementById('f-min-stock').value) || 0,
      cost: parseFloat(document.getElementById('f-cost').value) || 0,
      sku: document.getElementById('f-sku').value,
      supplier_id: document.getElementById('f-supplier').value || null,
      cal: parseFloat(document.getElementById('f-cal').value) || 0,
      protein: parseFloat(document.getElementById('f-protein').value) || 0,
      carbs: parseFloat(document.getElementById('f-carbs').value) || 0,
      fat: parseFloat(document.getElementById('f-fat').value) || 0,
      fiber: parseFloat(document.getElementById('f-fiber').value) || 0,
      sodium: parseFloat(document.getElementById('f-sodium').value) || 0,
      allergens: getCheckedAllergens(),
    };
    try {
      if (id) { const u = await API.updateItem(id, data); this.data = this.data.map(i => i.id === id ? u : i); }
      else { const c = await API.createItem(data); this.data.push(c); }
      closeModal(); this.renderTable();
      toast(id ? 'Item updated' : 'Item created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this inventory item?')) return;
    try {
      await API.deleteItem(id);
      this.data = this.data.filter(i => i.id !== id);
      this.renderTable(); toast('Item deleted');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Name','Category','Unit','Stock','Min Stock','Cost/Unit','Cal/100g','Protein','Carbs','Fat','Fiber','Sodium','Allergens'],
      this.data.map(i => [i.name, i.category, i.unit, i.stock, i.min_stock, i.cost, i.cal, i.protein, i.carbs, i.fat, i.fiber, i.sodium, (i.allergens||[]).join('; ')])
    );
    downloadCSV(csv, 'inventory.csv');
    toast('Inventory exported');
  }
};
