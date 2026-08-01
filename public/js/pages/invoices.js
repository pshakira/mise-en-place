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
      <div class="metric-strip" id="inv-stats"></div>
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
            <th>Invoice #</th><th>Supplier</th><th class="num">Date</th><th class="num">Due</th>
            <th class="num">Net</th><th class="num">IVA</th><th class="num">To pay</th><th class="num">Items</th>
            <th>Category</th><th>Status</th><th></th>
          </tr></thead>
          <tbody id="inv-tbody"><tr><td colspan="11">${pageLoading()}</td></tr></tbody>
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
    const sum = (rows, field) => rows.reduce((s, i) => s + parseFloat(i[field] || 0), 0);
    const net = sum(this.data, 'amount');
    const vat = sum(this.data, 'vat_total');
    const due = sum(this.data, 'total_to_pay');
    const pending = sum(this.data.filter(i => i.status === 'Pending'), 'total_to_pay');
    const overdue = sum(this.data.filter(i => i.status === 'Overdue'), 'total_to_pay');
    const unreconciled = this.data.filter(i => !i.reconciled).length;

    document.getElementById('inv-stats').innerHTML = `
      <div class="metric"><div class="metric-label">Net invoiced</div>
        <div class="metric-value">${fmtEur(net)}</div>
        <div class="metric-note">${this.data.length} invoice${this.data.length === 1 ? '' : 's'}</div></div>
      <div class="metric"><div class="metric-label">IVA</div>
        <div class="metric-value">${fmtEur(vat)}</div></div>
      <div class="metric"><div class="metric-label">Total to pay</div>
        <div class="metric-value">${fmtEur(due)}</div></div>
      <div class="metric ${pending ? 'metric-warn' : ''}"><div class="metric-label">Pending</div>
        <div class="metric-value">${fmtEur(pending)}</div></div>
      <div class="metric ${overdue ? 'metric-bad' : ''}"><div class="metric-label">Overdue</div>
        <div class="metric-value">${fmtEur(overdue)}</div></div>
      <div class="metric ${unreconciled ? 'metric-bad' : 'metric-ok'}"><div class="metric-label">Reconciled</div>
        <div class="metric-value">${this.data.length - unreconciled}/${this.data.length}</div>
        ${unreconciled ? `<div class="metric-note">${unreconciled} disagree</div>` : ''}</div>`;
  },

  renderTable() {
    const rows = this.filtered();
    document.getElementById('inv-tbody').innerHTML = rows.length
      ? rows.map(i => `<tr>
          <td class="strong num" style="text-align:left;color:var(--accent)">${i.num || '—'}</td>
          <td>${i.supplier_name || '<span class="text-sm">— none —</span>'}</td>
          <td class="num">${fmtDate(i.date)}</td>
          <td class="num" style="color:${i.status==='Overdue'?'var(--red)':'inherit'}">${fmtDate(i.due)}</td>
          <td class="num">${fmtEur(i.amount)}
            ${!i.reconciled ? `<br><span class="cell-warn"
                 title="The header total says ${fmtEur(i.amount)}, but the line items add up to ${fmtEur(i.lines_total)}.">
                 lines: ${fmtEur(i.lines_total)}</span>` : ''}
          </td>
          <td class="num text-sm">${fmtEur(i.vat_total)}</td>
          <td class="num strong">${fmtEur(i.total_to_pay)}</td>
          <td class="num text-sm">${parseInt(i.line_count, 10) || 0}</td>
          <td><span class="tag tag-cat">${i.category || '—'}</span></td>
          <td>${statusTag(i.status)}</td>
          <td>
            <button class="btn btn-ghost btn-sm" onclick="InvoicesPage.openForm(${i.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="InvoicesPage.delete(${i.id})">Del</button>
          </td>
        </tr>`).join('')
      : '<tr><td colspan="11" class="empty-state">No invoices found</td></tr>';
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
        <div class="form-group"><label>Header total, net of IVA (€)</label>
          <input type="number" id="f-amount" value="${inv?.amount ?? ''}" placeholder="0.00" step="0.01"
                 oninput="InvoicesPage.updateTotals()">
          <span class="form-hint">Checked against the sum of the lines.</span></div>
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
          <p class="form-note" style="margin:2px 0 0">Enter how many units the invoice lists and the
          line total net of IVA — price per unit, IVA and the variation against the
          agreed price are worked out. Stock-linked lines set that item's latest
          price and record a delivery.</p>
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
      // Older lines were entered in purchase units rather than packs; fall back
      // to qty so they still load and edit correctly.
      inv.lines.forEach(l => this.addLineRow(
        l.item_id, l.description, l.units_on_invoice ?? l.qty, l.line_total,
        l.discount_percent == null ? '' : fmt(l.discount_percent * 100, 2).replace(/\.?0+$/, '')));
    } else {
      this.addLineRow();
    }
    this.updateTotals();
  },

  // Inputs match the Invoice Records sheet: the item, how many units were
  // delivered (H), and the line total net of IVA (J). Price per unit, variation
  // against the agreed price, and IVA are worked out from those.
  addLineRow(itemId = '', description = '', units = '', lineTotal = '', discountPercent = '') {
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
      <input data-role="units" type="number" step="0.001" placeholder="Units" value="${units}" oninput="InvoicesPage.updateTotals()">
      <input data-role="total" type="number" step="0.01" placeholder="Total €" value="${lineTotal}" oninput="InvoicesPage.updateTotals()">
      <input data-role="discount" type="number" step="0.1" min="0" max="100" placeholder="Disc %"
             title="Discount on this line, as a percentage" value="${discountPercent}"
             oninput="InvoicesPage.updateTotals()">
      <span data-role="derived" class="line-derived">—</span>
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
      const units = parseFloat(row.querySelector('[data-role=units]').value);
      if (!Number.isFinite(units) || units <= 0) continue;
      const discount = row.querySelector('[data-role=discount]').value;
      lines.push({
        item_id: row.querySelector('[data-role=item]').value || null,
        description: row.querySelector('[data-role=description]').value || null,
        units_on_invoice: units,
        line_total: parseFloat(row.querySelector('[data-role=total]').value) || 0,
        // Entered as a percentage, stored as the fraction the sheet uses.
        discount_percent: discount === '' ? null : parseFloat(discount) / 100,
        _rowId: rowId,
      });
    }
    return lines;
  },

  // Live preview of the sheet's derived columns while typing. The server
  // recomputes all of this on save and on read — this is only so the variation
  // is visible before you commit the line, not a second source of truth.
  updateTotals() {
    const totalsEl = document.getElementById('f-totals');
    if (!totalsEl) return;

    let net = 0, vat = 0, due = 0;

    for (const rowId of this.lineRows) {
      const row = document.getElementById('line-' + rowId);
      if (!row) continue;

      const itemId = row.querySelector('[data-role=item]').value;
      const item = this.inventory.find(i => String(i.id) === String(itemId));
      const units = parseFloat(row.querySelector('[data-role=units]').value) || 0;
      const lineTotal = parseFloat(row.querySelector('[data-role=total]').value) || 0;
      const discount = (parseFloat(row.querySelector('[data-role=discount]').value) || 0) / 100;

      // Sheet I: total quantity = pack size x units.
      const packSize = item && item.pack_quantity != null ? parseFloat(item.pack_quantity) : 1;
      const qty = units * (packSize || 1);
      // Sheet K.
      const perUnit = qty > 0 ? lineTotal / qty : 0;
      const rate = item && item.vat_rate != null ? parseFloat(item.vat_rate) : 0;

      net += lineTotal;
      // Sheet R: IVA is charged on the pre-discount total.
      vat += lineTotal * rate;
      // Sheet S.
      due += lineTotal * (1 - discount) + lineTotal * rate;

      const cell = row.querySelector('[data-role=derived]');
      if (!lineTotal || !qty) { cell.innerHTML = '—'; continue; }

      // Sheet O and P: agreed minus invoiced, so negative means overcharged.
      // The benchmark is the pack-derived price, not cost — cost is overwritten
      // by the newest invoice, which would compare this line against itself.
      const agreed = item
        ? parseFloat(item.pack_unit_price ?? item.cost)
        : 0;
      let variation = '';
      if (agreed > 0) {
        const pct = (agreed - perUnit) / agreed * 100;
        const over = pct < -0.05;
        const flat = Math.abs(pct) <= 0.05;
        variation = flat
          ? '<span class="text-sm">at agreed price</span>'
          : `<span style="color:${over ? 'var(--red)' : 'var(--green)'};font-size:10px">
               ${over ? '▲' : '▼'} ${fmt(Math.abs(pct), 1)}% vs agreed</span>`;
      }
      cell.innerHTML = `<span class="text-sm">${fmtUnitCost(perUnit)}/${item ? item.purchase_unit : 'unit'}</span>
        <br>${variation}`;
    }

    const header = parseFloat(document.getElementById('f-amount').value) || 0;
    const diff = net - header;
    const matches = Math.abs(diff) < 0.01;
    totalsEl.innerHTML = `
      <span class="text-sm">Net ${fmtEur(net)}</span>
      <span class="text-sm">+ IVA ${fmtEur(vat)}</span>
      <strong>= ${fmtEur(due)} to pay</strong>
      ${net || header ? `<span style="color:${matches ? 'var(--green)' : 'var(--red)'};font-size:11px">
        ${matches ? '✓ net matches header' : `≠ header by ${fmtEur(Math.abs(diff))}`}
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
        // Extraction is told to report the printed line total and to leave
        // unit_price at 0 rather than dividing, so prefer the total.
        l.line_total || (l.quantity && l.unit_price ? l.quantity * l.unit_price : '')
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
      ['Invoice #','Supplier','Date','Due','Header total (net)','Lines total (net)',
       'IVA','Total to pay','Reconciled','Category','Status','Notes'],
      this.data.map(i => [i.num, i.supplier_name, fmtDate(i.date), fmtDate(i.due),
        i.amount, i.lines_total, fmt(i.vat_total), fmt(i.total_to_pay),
        i.reconciled ? 'yes' : 'no', i.category, i.status, i.notes])
    );
    downloadCSV(csv, 'invoices.csv');
    toast('Invoices exported');
  }
};
