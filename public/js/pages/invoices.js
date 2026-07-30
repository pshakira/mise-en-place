const INVOICE_CATEGORIES = ['Produce','Meat & Seafood','Dairy','Dry Goods','Beverages','Equipment','Other'];

const InvoicesPage = {
  data: [],
  suppliers: [],
  inventory: [],
  lineRows: [],
  filters: { text: '', status: '', category: '' },

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Invoices</h2><p>Line-item detail feeds costing, stock and price history</p></div>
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
            <option value="">All Categories</option>${INVOICE_CATEGORIES.map(c=>`<option>${c}</option>`).join('')}
          </select>
        </div>
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr>
            <th>Invoice #</th><th>Supplier</th><th>Date</th><th>Due</th>
            <th>Total</th><th>Lines</th><th>Category</th><th>Status</th><th></th>
          </tr></thead>
          <tbody id="inv-tbody"><tr><td colspan="9">${pageLoading()}</td></tr></tbody>
        </table></div>
      </div>
    </div>`;
  },

  async load() {
    try {
      [this.data, this.suppliers, this.inventory] = await Promise.all([
        API.getInvoices(), API.getSuppliers(), API.getInventory(),
      ]);
      this.renderTable();
      this.renderStats();
    } catch (e) { toast('Failed to load invoices: ' + e.message, 'error'); }
  },

  filter(key, val) { this.filters[key] = val; this.renderTable(); },

  filtered() {
    const text = String(this.filters.text || '').toLowerCase();
    return this.data.filter(i =>
      (!text || [i.num, i.supplier_name, i.category, i.notes].some(f => (f||'').toLowerCase().includes(text))) &&
      (!this.filters.status || i.status === this.filters.status) &&
      (!this.filters.category || i.category === this.filters.category)
    );
  },

  renderStats() {
    const total = this.data.reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    const pending = this.data.filter(i => i.status === 'Pending').reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    const overdue = this.data.filter(i => i.status === 'Overdue').reduce((s, i) => s + parseFloat(i.amount || 0), 0);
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
          <td>${i.supplier_name || '<span class="text-sm">— none —</span>'}</td>
          <td>${fmtDate(i.date)}</td>
          <td style="color:${i.status==='Overdue'?'var(--red)':'inherit'}">${fmtDate(i.due)}</td>
          <td class="strong">${fmtEur(i.amount)}</td>
          <td class="text-sm">
            ${parseInt(i.line_count, 10) || 0}
            ${!i.reconciled ? `<span class="tag tag-overdue" style="font-size:9px"
                 title="Lines total ${fmtEur(i.lines_total)} does not match the header total">≠ ${fmtEur(i.lines_total)}</span>` : ''}
          </td>
          <td><span class="tag tag-cat">${i.category || '—'}</span></td>
          <td>${statusTag(i.status)}</td>
          <td>
            <button class="btn btn-ghost btn-sm" onclick="InvoicesPage.openForm(${i.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="InvoicesPage.delete(${i.id})">Del</button>
          </td>
        </tr>`).join('')
      : '<tr><td colspan="9" class="empty-state">No invoices found</td></tr>';
  },

  async openForm(id) {
    let inv = null;
    if (id) {
      try { inv = await API.getInvoice(id); }
      catch (e) { return toast('Could not load invoice: ' + e.message, 'error'); }
    }
    this.lineRows = [];

    const supOpts = this.suppliers.map(s =>
      `<option value="${s.id}" ${inv && String(inv.supplier_id) === String(s.id) ? 'selected' : ''}>${s.name}</option>`).join('');

    openModal(`
      <h3>${inv ? 'Edit Invoice' : 'Add Invoice'}</h3>

      ${!inv ? `
      <div class="extract-box mb-14">
        <div class="flex-between" style="flex-wrap:wrap;gap:8px">
          <div>
            <strong style="font-size:13px">Photograph the paper invoice</strong>
            <p class="form-note" style="margin:2px 0 0">Fills this form in for you. Nothing is saved until you review and press Save.</p>
          </div>
          <div class="flex gap-8">
            <input type="file" id="f-photo" accept="image/jpeg,image/png,image/webp" style="display:none"
                   onchange="InvoicesPage.onPhoto(this)">
            <button class="btn btn-ghost btn-sm" id="f-photo-btn"
                    onclick="document.getElementById('f-photo').click()">Choose photo</button>
          </div>
        </div>
        <div id="f-extract-status" class="form-note" style="margin-top:8px"></div>
      </div>` : ''}

      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Invoice Number</label>
          <input id="f-num" value="${inv?.num||''}" placeholder="INV-2024-001"></div>
        <div class="form-group"><label>Supplier</label>
          <select id="f-supplier">
            <option value="">— Select supplier —</option>${supOpts}
          </select>
          <span class="form-hint">Suppliers are managed on the Suppliers page.</span>
        </div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${optionsHTML(INVOICE_CATEGORIES, inv?.category)}</select>
        </div>
      </div>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Invoice Date</label>
          <input type="date" id="f-date" value="${inv?.date ? fmtDate(inv.date) : ''}"></div>
        <div class="form-group"><label>Due Date</label>
          <input type="date" id="f-due" value="${inv?.due ? fmtDate(inv.due) : ''}"></div>
        <div class="form-group"><label>Header total (€)</label>
          <input type="number" id="f-amount" value="${inv?.amount ?? ''}" placeholder="0.00" step="0.01"
                 oninput="InvoicesPage.updateTotals()"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Status</label>
          <select id="f-status">${optionsHTML(['Pending','Paid','Overdue'], inv?.status || 'Pending')}</select>
        </div>
        <div class="form-group"><label>Notes</label>
          <input id="f-notes" value="${inv?.notes||''}" placeholder="Optional"></div>
      </div>
      <input type="hidden" id="f-image-key" value="${inv?.image_key||''}">

      <hr class="divider">
      <div class="flex-between mb-14">
        <div>
          <strong style="font-size:13px">Line items</strong>
          <p class="form-note" style="margin:2px 0 0">Quantities in the item's purchase unit.
          Stock-linked lines set that item's latest price and record a delivery.</p>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="InvoicesPage.addLineRow()">+ Add line</button>
      </div>
      <div id="line-rows" class="line-rows"></div>
      <div id="f-totals" class="totals-row"></div>

      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="InvoicesPage.save(${id||'null'})">Save Invoice</button>
      </div>`, { wide: true });

    if (inv && inv.lines && inv.lines.length) {
      inv.lines.forEach(l => this.addLineRow(l.item_id, l.description, l.qty, l.unit_price));
    } else {
      this.addLineRow();
    }
    this.updateTotals();
  },

  addLineRow(itemId = '', description = '', qty = '', unitPrice = '') {
    const rowId = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
    this.lineRows.push(rowId);

    const opts = this.inventory.map(i =>
      `<option value="${i.id}" ${String(i.id) === String(itemId) ? 'selected' : ''}>${i.name} (${i.purchase_unit})</option>`).join('');

    const row = document.createElement('div');
    row.id = 'line-' + rowId;
    row.className = 'line-row';
    row.innerHTML = `
      <select data-role="item" onchange="InvoicesPage.updateTotals()">
        <option value="">— not a stock item —</option>${opts}
      </select>
      <input data-role="description" placeholder="Description as printed" value="${(description || '').replace(/"/g, '&quot;')}">
      <input data-role="qty" type="number" step="0.001" placeholder="Qty" value="${qty}" oninput="InvoicesPage.updateTotals()">
      <input data-role="price" type="number" step="0.0001" placeholder="Unit €" value="${unitPrice}" oninput="InvoicesPage.updateTotals()">
      <span data-role="total" class="line-total">—</span>
      <button class="btn btn-danger btn-sm" style="padding:5px;justify-content:center"
              onclick="InvoicesPage.removeLineRow('${rowId}')">✕</button>`;
    document.getElementById('line-rows').appendChild(row);
    this.updateTotals();
  },

  removeLineRow(rowId) {
    const el = document.getElementById('line-' + rowId);
    if (el) el.remove();
    this.lineRows = this.lineRows.filter(r => r !== rowId);
    this.updateTotals();
  },

  readLines() {
    const lines = [];
    for (const rowId of this.lineRows) {
      const row = document.getElementById('line-' + rowId);
      if (!row) continue;
      const qty = parseFloat(row.querySelector('[data-role=qty]').value);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      lines.push({
        item_id: row.querySelector('[data-role=item]').value || null,
        description: row.querySelector('[data-role=description]').value || null,
        qty,
        unit_price: parseFloat(row.querySelector('[data-role=price]').value) || 0,
        _rowId: rowId,
      });
    }
    return lines;
  },

  // Live reconciliation: the header total and the lines should agree before saving.
  updateTotals() {
    const totalsEl = document.getElementById('f-totals');
    if (!totalsEl) return;

    let linesTotal = 0;
    for (const rowId of this.lineRows) {
      const row = document.getElementById('line-' + rowId);
      if (!row) continue;
      const qty = parseFloat(row.querySelector('[data-role=qty]').value) || 0;
      const price = parseFloat(row.querySelector('[data-role=price]').value) || 0;
      const lineTotal = qty * price;
      row.querySelector('[data-role=total]').textContent = lineTotal ? fmtEur(lineTotal) : '—';
      linesTotal += lineTotal;
    }

    const header = parseFloat(document.getElementById('f-amount').value) || 0;
    const diff = linesTotal - header;
    const matches = Math.abs(diff) < 0.01;
    totalsEl.innerHTML = `
      <span class="text-sm">Lines total</span>
      <strong>${fmtEur(linesTotal)}</strong>
      ${linesTotal || header ? `<span style="color:${matches ? 'var(--green)' : 'var(--red)'};font-size:11px">
        ${matches ? '✓ matches header total' : `≠ header total by ${fmtEur(Math.abs(diff))}`}
      </span>` : ''}`;
  },

  async onPhoto(input) {
    const file = input.files && input.files[0];
    if (!file) return;

    const status = document.getElementById('f-extract-status');
    const button = document.getElementById('f-photo-btn');
    button.disabled = true;
    status.innerHTML = '<span class="spinner"></span> Reading the invoice…';

    try {
      const { base64, mediaType } = await prepareImageForExtraction(file);
      const result = await API.extractInvoice(base64, mediaType);
      this.applyDraft(result);
      status.textContent = 'Draft filled in below — check every line before saving.';
    } catch (e) {
      status.innerHTML = `<span style="color:var(--red)">${e.message}</span>`;
      toast('Extraction failed: ' + e.message, 'error');
    } finally {
      button.disabled = false;
      input.value = '';
    }
  },

  // Populates the form from an extraction result. Values are suggestions: the
  // user reviews them and presses Save, which is the only thing that writes.
  applyDraft(result) {
    const draft = result.draft || {};

    if (draft.invoice_number) document.getElementById('f-num').value = draft.invoice_number;
    if (draft.invoice_date) document.getElementById('f-date').value = draft.invoice_date;
    if (draft.due_date) document.getElementById('f-due').value = draft.due_date;
    if (draft.total) document.getElementById('f-amount').value = draft.total;
    if (result.image_key) document.getElementById('f-image-key').value = result.image_key;
    if (result.supplier_id) document.getElementById('f-supplier').value = result.supplier_id;

    if (result.supplier_unmatched) {
      toast(`No supplier matches "${draft.supplier_name}" — pick one, or add it on the Suppliers page.`, 'error');
    }

    document.getElementById('line-rows').innerHTML = '';
    this.lineRows = [];
    const lines = draft.lines || [];
    if (lines.length) {
      lines.forEach(l => this.addLineRow(
        l.suggested_item_id || '',
        l.description || '',
        l.quantity || '',
        l.unit_price || ''
      ));
    } else {
      this.addLineRow();
    }
    this.updateTotals();
  },

  async save(id) {
    const data = {
      num: document.getElementById('f-num').value || null,
      supplier_id: document.getElementById('f-supplier').value || null,
      date: document.getElementById('f-date').value || null,
      due: document.getElementById('f-due').value || null,
      amount: parseFloat(document.getElementById('f-amount').value) || 0,
      category: document.getElementById('f-category').value,
      status: document.getElementById('f-status').value,
      notes: document.getElementById('f-notes').value || null,
      image_key: document.getElementById('f-image-key').value || null,
      lines: this.readLines().map(({ _rowId, ...line }) => line),
    };

    try {
      if (id) await API.updateInvoice(id, data);
      else await API.createInvoice(data);
      closeModal();
      // Prices and stock both move when an invoice is saved, so reload rather
      // than patching the row in place.
      await this.load();
      toast(id ? 'Invoice updated' : 'Invoice created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this invoice? Its line items, delivery movements and price history go with it.')) return;
    try {
      await API.deleteInvoice(id);
      await this.load();
      toast('Invoice deleted');
    } catch (e) { toast(e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Invoice #','Supplier','Date','Due','Header total','Lines total','Reconciled','Category','Status','Notes'],
      this.data.map(i => [i.num, i.supplier_name, fmtDate(i.date), fmtDate(i.due),
        i.amount, i.lines_total, i.reconciled ? 'yes' : 'no', i.category, i.status, i.notes])
    );
    downloadCSV(csv, 'invoices.csv');
    toast('Invoices exported');
  }
};
