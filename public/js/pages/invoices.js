const InvoicesPage = {
  data: [],
  filters: { text: '', status: '', category: '' },

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Invoices</h2><p>Track all distributor invoices</p></div>
        <div class="flex gap-8">
          <button class="btn btn-ghost btn-sm" onclick="InvoicesPage.exportCSV()">Export CSV</button>
          <button class="btn btn-primary" onclick="InvoicesPage.openForm()">+ Add Invoice</button>
        </div>
      </div>
      <div class="grid-3 mb-18" id="inv-stats"></div>
      <div class="card">
        <div class="flex gap-8 mb-14" style="flex-wrap:wrap">
          <div class="searchbar" style="flex:1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
            <input placeholder="Search invoices..." oninput="InvoicesPage.filter('text', this.value)">
          </div>
          <select style="width:140px" onchange="InvoicesPage.filter('status', this.value)">
            <option value="">All Statuses</option><option>Paid</option><option>Pending</option><option>Overdue</option>
          </select>
          <select style="width:150px" onchange="InvoicesPage.filter('category', this.value)">
            <option value="">All Categories</option><option>Produce</option><option>Meat & Seafood</option><option>Dairy</option><option>Dry Goods</option><option>Beverages</option><option>Equipment</option><option>Other</option>
          </select>
        </div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr><th>Invoice #</th><th>Supplier</th><th>Date</th><th>Due</th><th>Amount</th><th>Category</th><th>Status</th><th></th></tr></thead>
          <tbody id="inv-tbody"><tr><td colspan="8">${pageLoading()}</td></tr></tbody>
        </table></div>
      </div>
    </div>`;
  },

  async load() {
    try {
      this.data = await API.getInvoices();
      this.renderTable();
      this.renderStats();
    } catch (e) { toast('Failed to load invoices: ' + e.message, 'error'); }
  },

  filter(key, val) { this.filters[key] = val.toLowerCase(); this.renderTable(); },

  filtered() {
    return this.data.filter(i =>
      (!this.filters.text || [i.num, i.supplier, i.category, i.notes].some(f => (f||'').toLowerCase().includes(this.filters.text))) &&
      (!this.filters.status || i.status === this.filters.status) &&
      (!this.filters.category || i.category === this.filters.category)
    );
  },

  renderStats() {
    const total = this.data.reduce((s, i) => s + parseFloat(i.amount), 0);
    const pending = this.data.filter(i => i.status === 'Pending').reduce((s, i) => s + parseFloat(i.amount), 0);
    const overdue = this.data.filter(i => i.status === 'Overdue').reduce((s, i) => s + parseFloat(i.amount), 0);
    document.getElementById('inv-stats').innerHTML = `
      <div class="card-sm"><div class="stat-label">Total Invoiced</div><div style="font-size:20px;font-family:'Playfair Display',serif">${fmtEur(total)}</div></div>
      <div class="card-sm"><div class="stat-label">Pending</div><div style="font-size:20px;font-family:'Playfair Display',serif;color:var(--accent)">${fmtEur(pending)}</div></div>
      <div class="card-sm"><div class="stat-label">Overdue</div><div style="font-size:20px;font-family:'Playfair Display',serif;color:var(--red)">${fmtEur(overdue)}</div></div>`;
  },

  renderTable() {
    const rows = this.filtered();
    document.getElementById('inv-tbody').innerHTML = rows.length
      ? rows.map(i => `<tr>
          <td class="strong">${i.num || '—'}</td>
          <td>${i.supplier}</td>
          <td>${i.date ? i.date.split('T')[0] : '—'}</td>
          <td style="color:${i.status==='Overdue'?'var(--red)':'inherit'}">${i.due ? i.due.split('T')[0] : '—'}</td>
          <td class="strong">${fmtEur(i.amount)}</td>
          <td><span class="tag tag-cat">${i.category}</span></td>
          <td>${statusTag(i.status)}</td>
          <td>
            <button class="btn btn-ghost btn-sm" onclick="InvoicesPage.openForm(${i.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="InvoicesPage.delete(${i.id})">Del</button>
          </td>
        </tr>`).join('')
      : '<tr><td colspan="8" class="empty-state">No invoices found</td></tr>';
  },

  async openForm(id) {
    const inv = id ? this.data.find(i => i.id === id) : null;
    const suppliers = await API.getSuppliers().catch(() => []);
    const supOpts = suppliers.map(s => `<option value="${s.name}" ${inv?.supplier===s.name?'selected':''}>${s.name}</option>`).join('');

    openModal(`
      <h3>${inv ? 'Edit Invoice' : 'Add Invoice'}</h3>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Invoice Number</label><input id="f-num" value="${inv?.num||''}" placeholder="INV-2024-001"></div>
        <div class="form-group"><label>Supplier</label>
          <select id="f-sup-sel" onchange="document.getElementById('f-supplier').value=this.value">
            <option value="">— Select supplier —</option>${supOpts}
          </select>
        </div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Supplier Name</label><input id="f-supplier" value="${inv?.supplier||''}" placeholder="Or type name"></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${['Produce','Meat & Seafood','Dairy','Dry Goods','Beverages','Equipment','Other'].map(c=>`<option ${inv?.category===c?'selected':''}>${c}</option>`).join('')}</select>
        </div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Invoice Date</label><input type="date" id="f-date" value="${inv?.date?inv.date.split('T')[0]:''}"></div>
        <div class="form-group"><label>Due Date</label><input type="date" id="f-due" value="${inv?.due?inv.due.split('T')[0]:''}"></div>
        <div class="form-group"><label>Amount (€)</label><input type="number" id="f-amount" value="${inv?.amount||''}" placeholder="0.00" step="0.01"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Status</label>
          <select id="f-status">${['Pending','Paid','Overdue'].map(s=>`<option ${inv?.status===s?'selected':''}>${s}</option>`).join('')}</select>
        </div>
        <div class="form-group"><label>Notes</label><input id="f-notes" value="${inv?.notes||''}" placeholder="Optional"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="InvoicesPage.save(${id||'null'})">Save Invoice</button>
      </div>`, { wide: true });
  },

  async save(id) {
    const data = {
      num: document.getElementById('f-num').value,
      supplier: document.getElementById('f-supplier').value || document.getElementById('f-sup-sel').value || 'Unknown',
      date: document.getElementById('f-date').value || null,
      due: document.getElementById('f-due').value || null,
      amount: parseFloat(document.getElementById('f-amount').value) || 0,
      category: document.getElementById('f-category').value,
      status: document.getElementById('f-status').value,
      notes: document.getElementById('f-notes').value,
    };
    try {
      if (id) { const updated = await API.updateInvoice(id, data); this.data = this.data.map(i => i.id === id ? updated : i); }
      else { const created = await API.createInvoice(data); this.data.unshift(created); }
      closeModal(); this.renderTable(); this.renderStats();
      toast(id ? 'Invoice updated' : 'Invoice created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this invoice?')) return;
    try {
      await API.deleteInvoice(id);
      this.data = this.data.filter(i => i.id !== id);
      this.renderTable(); this.renderStats();
      toast('Invoice deleted');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Invoice #','Supplier','Date','Due','Amount','Category','Status','Notes'],
      this.data.map(i => [i.num, i.supplier, i.date, i.due, i.amount, i.category, i.status, i.notes])
    );
    downloadCSV(csv, 'invoices.csv');
    toast('Invoices exported');
  }
};
