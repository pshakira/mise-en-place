// Supplier price-change detection — the owner's first-release priority.
//
// Everything here is derived from invoice lines. If this page is empty, it is
// because items need at least two priced invoices from the same supplier before
// a change exists to detect.
const PricesPage = {
  changes: [],
  threshold: 0,

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Price Changes</h2><p>What your suppliers changed since the previous invoice</p></div>
        <div class="flex gap-8">
          <button class="btn btn-ghost btn-sm" onclick="PricesPage.exportCSV()">Export CSV</button>
        </div>
      </div>
      <div class="card mb-18">
        <div class="flex gap-8" style="flex-wrap:wrap;align-items:flex-end">
          <div class="form-group" style="width:200px">
            <label>Only show changes of at least</label>
            <select onchange="PricesPage.setThreshold(this.value)">
              <option value="0">Any change</option>
              <option value="2">2%</option>
              <option value="5">5%</option>
              <option value="10">10%</option>
              <option value="20">20%</option>
            </select>
          </div>
          <p class="form-note" style="flex:1;min-width:220px">
            Compared per item and supplier: two suppliers quoting different prices
            for the same item is not a change.
          </p>
        </div>
      </div>
      <div id="price-summary" class="metric-strip"></div>
      <div class="card">
        <div class="tbl-wrap"><table class="tbl">
          <thead><tr>
            <th>Item</th><th>Supplier</th><th class="num">Previous</th><th class="num">Current</th>
            <th class="num">Change</th><th class="num">%</th><th class="num">Since</th><th></th>
          </tr></thead>
          <tbody id="price-tbody"><tr><td colspan="8">${pageLoading()}</td></tr></tbody>
        </table></div>
      </div>
    </div>`;
  },

  async load() {
    try {
      this.changes = await API.getPriceChanges(this.threshold);
      this.renderSummary();
      this.renderTable();
    } catch (e) { toast('Failed to load price changes: ' + e.message, 'error'); }
  },

  async setThreshold(value) {
    this.threshold = parseFloat(value) || 0;
    await this.load();
  },

  renderSummary() {
    const rises = this.changes.filter(c => parseFloat(c.delta) > 0);
    const falls = this.changes.filter(c => parseFloat(c.delta) < 0);
    const biggest = this.changes
      .filter(c => c.delta_percent !== null)
      .sort((a, b) => Math.abs(parseFloat(b.delta_percent)) - Math.abs(parseFloat(a.delta_percent)))[0];

    // Money impact, not just a count: a 30% rise on parsley matters less than a
    // 3% rise on the thing you buy 40kg of.
    const exposure = rises.reduce((s, c) => s + Math.abs(parseFloat(c.delta || 0)), 0);

    document.getElementById('price-summary').innerHTML = `
      <div class="metric ${rises.length ? 'metric-bad' : 'metric-ok'}">
        <div class="metric-label">Price rises</div>
        <div class="metric-value">${rises.length}</div></div>
      <div class="metric ${falls.length ? 'metric-ok' : ''}">
        <div class="metric-label">Price falls</div>
        <div class="metric-value">${falls.length}</div></div>
      <div class="metric"><div class="metric-label">Biggest move</div>
        <div class="metric-value">${biggest ? fmtPct(biggest.delta_percent) : '—'}</div>
        ${biggest ? `<div class="metric-note">${biggest.item_name}</div>` : ''}</div>
      <div class="metric"><div class="metric-label">Added cost / unit</div>
        <div class="metric-value">${fmtEur(exposure)}</div>
        <div class="metric-note">summed across rises</div></div>`;
  },

  renderTable() {
    const body = document.getElementById('price-tbody');
    if (!this.changes.length) {
      body.innerHTML = `<tr><td colspan="8" class="empty-state">
        No price changes at this threshold. An item needs two priced invoices from
        the same supplier before a change can be detected.
      </td></tr>`;
      return;
    }
    body.innerHTML = this.changes.map(c => {
      const delta = parseFloat(c.delta);
      const colour = delta > 0 ? 'var(--red)' : 'var(--green)';
      return `<tr>
        <td class="strong">${c.item_name}<br><span class="text-sm">per ${c.purchase_unit}</span></td>
        <td>${c.supplier_name}</td>
        <td class="num">${fmtEur(c.previous_price)}<br><span class="text-sm">${fmtDate(c.previous_date)}</span></td>
        <td class="num strong">${fmtEur(c.current_price)}<br><span class="text-sm">${fmtDate(c.current_date)}</span></td>
        <td class="num" style="color:${colour}">${delta > 0 ? '+' : ''}${fmtEur(delta)}</td>
        <td class="num" style="color:${colour};font-weight:600">${fmtPct(c.delta_percent)}</td>
        <td class="num text-sm">${c.current_invoice_num || '—'}</td>
        <td><button class="btn btn-ghost btn-sm" onclick="PricesPage.openHistory(${c.item_id}, '${String(c.item_name).replace(/'/g, "\\'")}')">History</button></td>
      </tr>`;
    }).join('');
  },

  async openHistory(itemId, itemName) {
    let history = [];
    try { history = await API.getPriceHistory(itemId); }
    catch (e) { return toast('Could not load history: ' + e.message, 'error'); }

    openModal(`
      <h3>${itemName} — price history</h3>
      <p class="form-note" style="margin-bottom:12px">Every invoice line recorded for this item, newest first.</p>
      <div class="tbl-wrap"><table class="nutr-table">
        <thead><tr><th>Date</th><th>Supplier</th><th>Unit price</th><th>Qty</th><th>Invoice</th></tr></thead>
        <tbody>${history.length ? history.map(h => `<tr>
          <td>${fmtDate(h.priced_on)}</td>
          <td>${h.supplier_name || '—'}</td>
          <td class="strong">${fmtEur(h.unit_price)}</td>
          <td>${fmt(h.qty, 2)}</td>
          <td>${h.invoice_num || '—'}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="empty-state">No invoice lines for this item yet</td></tr>'}</tbody>
      </table></div>
      <div class="modal-footer"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
    `, { wide: true });
  },

  exportCSV() {
    const csv = toCSV(
      ['Item','Purchase unit','Supplier','Previous price','Previous date','Current price','Current date','Delta','Delta %','Invoice'],
      this.changes.map(c => [c.item_name, c.purchase_unit, c.supplier_name,
        c.previous_price, fmtDate(c.previous_date), c.current_price, fmtDate(c.current_date),
        fmt(c.delta), c.delta_percent === null ? '' : fmt(c.delta_percent, 2), c.current_invoice_num])
    );
    downloadCSV(csv, 'price-changes.csv');
    toast('Price changes exported');
  }
};
