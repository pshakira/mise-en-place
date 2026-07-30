const SuppliersPage = {
  data: [],

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Suppliers</h2><p>Manage your distributor contacts</p></div>
        <button class="btn btn-primary" onclick="SuppliersPage.openForm()">+ Add Supplier</button>
      </div>
      <div id="suppliers-grid" class="grid-3">${pageLoading()}</div>
    </div>`;
  },

  async load() {
    try {
      // Spend now arrives with each supplier, aggregated on the real foreign key
      // rather than matched on name.
      this.data = await API.getSuppliers();
      this.renderGrid();
    } catch (e) { toast('Failed to load suppliers: ' + e.message, 'error'); }
  },

  renderGrid() {
    const grid = document.getElementById('suppliers-grid');
    if (!this.data.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
        <p style="margin-bottom:12px">No suppliers yet</p>
        <button class="btn btn-primary" onclick="SuppliersPage.openForm()">Add first supplier</button>
      </div>`; return;
    }
    grid.innerHTML = this.data.map(s => `
      <div class="supplier-card">
        <div class="flex-between mb-14">
          <div style="font-weight:500;font-size:14px">${s.name}</div>
          <span class="tag tag-cat">${s.category}</span>
        </div>
        ${s.contact ? `<div class="text-sm" style="margin-bottom:3px">${s.contact}</div>` : ''}
        ${s.phone ? `<div style="font-size:12px;color:var(--text2);margin-bottom:2px">${s.phone}</div>` : ''}
        ${s.email ? `<div style="font-size:12px;color:var(--blue);margin-bottom:4px">${s.email}</div>` : ''}
        ${s.terms ? `<div class="text-sm">Terms: ${s.terms}</div>` : ''}
        ${s.notes ? `<div class="text-sm" style="margin-top:6px;font-style:italic">${s.notes}</div>` : ''}
        <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
          <span class="text-sm">Spend: <strong style="color:var(--text)">${fmtEur(s.total_spend)}</strong>
            · ${s.invoice_count} invoice${parseInt(s.invoice_count, 10) === 1 ? '' : 's'}</span>
          <div class="flex gap-8">
            <button class="btn btn-ghost btn-sm" onclick="SuppliersPage.openForm(${s.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="SuppliersPage.delete(${s.id})">Del</button>
          </div>
        </div>
      </div>`).join('');
  },

  openForm(id) {
    const s = id ? this.data.find(x => x.id === id) : null;
    openModal(`
      <h3>${s ? 'Edit Supplier' : 'Add Supplier'}</h3>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Company Name</label><input id="f-name" value="${s?.name||''}" placeholder="Fresh Produce Co."></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${['Produce','Meat & Seafood','Dairy','Dry Goods','Beverages','Equipment','Other'].map(c=>`<option ${s?.category===c?'selected':''}>${c}</option>`).join('')}</select>
        </div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Contact Name</label><input id="f-contact" value="${s?.contact||''}" placeholder="João Silva"></div>
        <div class="form-group"><label>Phone</label><input id="f-phone" value="${s?.phone||''}" placeholder="+351 912 345 678"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Email</label><input id="f-email" value="${s?.email||''}" placeholder="orders@supplier.com"></div>
        <div class="form-group"><label>Payment Terms</label>
          <select id="f-terms">${['Net 15','Net 30','Net 45','COD','Prepaid'].map(t=>`<option ${s?.terms===t?'selected':''}>${t}</option>`).join('')}</select>
        </div>
      </div>
      <div class="form-group mb-14"><label>Address</label><input id="f-address" value="${s?.address||''}" placeholder="Rua do Comércio 45, Lisboa"></div>
      <div class="form-group"><label>Notes</label><textarea id="f-notes" rows="2" placeholder="Delivery schedule, min order, etc.">${s?.notes||''}</textarea></div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="SuppliersPage.save(${id||'null'})">Save Supplier</button>
      </div>`);
  },

  async save(id) {
    const data = {
      name: document.getElementById('f-name').value || 'Unnamed Supplier',
      category: document.getElementById('f-category').value,
      contact: document.getElementById('f-contact').value,
      phone: document.getElementById('f-phone').value,
      email: document.getElementById('f-email').value,
      terms: document.getElementById('f-terms').value,
      address: document.getElementById('f-address').value,
      notes: document.getElementById('f-notes').value,
    };
    try {
      if (id) { const u = await API.updateSupplier(id, data); this.data = this.data.map(s => s.id === id ? u : s); }
      else { const c = await API.createSupplier(data); this.data.push(c); }
      closeModal(); this.renderGrid();
      toast(id ? 'Supplier updated' : 'Supplier created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this supplier?')) return;
    try {
      await API.deleteSupplier(id);
      this.data = this.data.filter(s => s.id !== id);
      this.renderGrid(); toast('Supplier deleted');
    } catch (e) {
      // The server refuses when invoices still reference the supplier, and says why.
      toast(e.message, 'error');
    }
  }
};
