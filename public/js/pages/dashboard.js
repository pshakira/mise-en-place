const DashboardPage = {
  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Dashboard</h2><p>Restaurant overview at a glance</p></div>
        <button class="btn btn-ghost btn-sm" onclick="DashboardPage.exportAll()">Export all CSV</button>
      </div>
      <div id="dash-content">${pageLoading()}</div>
    </div>`;
  },

  async load() {
    try {
      const [invoices, inventory, recipes, suppliers, priceChanges] = await Promise.all([
        API.getInvoices(), API.getInventory(), API.getRecipes(), API.getSuppliers(),
        API.getPriceChanges(0),
      ]);
      this.renderContent(invoices, inventory, recipes, suppliers, priceChanges);
    } catch (e) {
      document.getElementById('dash-content').innerHTML =
        `<p style="color:var(--red)">Failed to load dashboard: ${e.message}</p>`;
    }
  },

  renderContent(invoices, inventory, recipes, suppliers, priceChanges) {
    const now = new Date();
    const monthly = invoices.filter(i => {
      if (!i.date) return false;
      const d = new Date(i.date);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    const spend = monthly.reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    const pending = invoices.filter(i => i.status === 'Pending').length;
    const overdue = invoices.filter(i => i.status === 'Overdue').reduce((s, i) => s + parseFloat(i.amount || 0), 0);
    const lowStock = inventory.filter(i => i.low_stock);
    const unreconciled = invoices.filter(i => !i.reconciled);
    const rises = priceChanges.filter(c => parseFloat(c.delta) > 0);

    // Food cost across recipes that have both a price and a cost — the measure the
    // PRD names as the success criterion, so it belongs on the front page.
    const priced = recipes.filter(r => r.computed && r.price && parseFloat(r.price) > 0);
    const foodCostPct = priced.length
      ? (priced.reduce((s, r) => s + r.computed.per_serving.cost, 0) /
         priced.reduce((s, r) => s + parseFloat(r.price), 0)) * 100
      : null;

    const spendBySupplier = {};
    invoices.forEach(i => {
      const key = i.supplier_name || '— unassigned —';
      spendBySupplier[key] = (spendBySupplier[key] || 0) + parseFloat(i.amount || 0);
    });
    const topSuppliers = Object.entries(spendBySupplier).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxSpend = topSuppliers[0]?.[1] || 1;

    document.getElementById('dash-content').innerHTML = `
      <div class="grid-4 mb-20">
        <div class="stat-card"><div class="stat-label">Monthly Spend</div><div class="stat-value">${fmtEur(spend)}</div><div class="stat-badge badge-red">${fmtEur(overdue)} overdue</div></div>
        <div class="stat-card"><div class="stat-label">Food Cost</div>
          <div class="stat-value">${foodCostPct === null ? '—' : fmt(foodCostPct, 1) + '%'}</div>
          <div class="stat-badge ${foodCostPct !== null && foodCostPct <= 35 ? 'badge-green' : 'badge-amber'}">
            ${priced.length} priced recipe${priced.length === 1 ? '' : 's'}</div></div>
        <div class="stat-card"><div class="stat-label">Price Rises</div>
          <div class="stat-value">${rises.length}</div>
          <div class="stat-badge ${rises.length ? 'badge-red' : 'badge-green'}">since last invoice</div></div>
        <div class="stat-card"><div class="stat-label">Inventory Items</div><div class="stat-value">${inventory.length}</div>
          <div class="stat-badge ${lowStock.length ? 'badge-red' : 'badge-green'}">${lowStock.length} low stock</div></div>
      </div>

      ${rises.length ? `
      <div class="card mb-14">
        <div class="flex-between mb-14">
          <h3 style="font-size:15px">Supplier price rises</h3>
          <button class="btn btn-ghost btn-sm" onclick="App.navigate('prices')">View all</button>
        </div>
        <table class="tbl"><thead><tr><th>Item</th><th>Supplier</th><th>Was</th><th>Now</th><th>Change</th></tr></thead>
          <tbody>${rises.slice(0, 5).map(c => `<tr>
            <td class="strong">${c.item_name}</td>
            <td>${c.supplier_name}</td>
            <td>${fmtEur(c.previous_price)}</td>
            <td>${fmtEur(c.current_price)}</td>
            <td style="color:var(--red);font-weight:600">${fmtPct(c.delta_percent)}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>` : ''}

      ${unreconciled.length ? `
      <div class="card mb-14" style="border-color:#3f1515">
        <div class="flex-between">
          <div>
            <h3 style="font-size:15px">${unreconciled.length === 1
              ? "1 invoice doesn't reconcile"
              : `${unreconciled.length} invoices don't reconcile`}</h3>
            <p class="form-note" style="margin-top:4px">The header total and the sum of the line items disagree.</p>
          </div>
          <button class="btn btn-ghost btn-sm" onclick="App.navigate('invoices')">Review</button>
        </div>
      </div>` : ''}

      <div class="grid-2 mb-14">
        <div class="card">
          <div class="flex-between mb-14"><h3 style="font-size:15px">Recent Invoices</h3><button class="btn btn-ghost btn-sm" onclick="App.navigate('invoices')">View all</button></div>
          <div class="tbl-wrap"><table class="tbl tbl-compact"><thead><tr><th>Supplier</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>${invoices.slice(0,5).map(i => `<tr><td class="strong">${i.supplier_name || '—'}</td><td>${fmtEur(i.amount)}</td><td>${statusTag(i.status)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty-state">No invoices yet</td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="card">
          <div class="flex-between mb-14"><h3 style="font-size:15px">Low Stock Alerts</h3><button class="btn btn-ghost btn-sm" onclick="App.navigate('inventory')">View all</button></div>
          <div class="tbl-wrap"><table class="tbl tbl-compact"><thead><tr><th>Item</th><th>Stock</th><th>Min</th></tr></thead>
          <tbody>${lowStock.length
            ? lowStock.slice(0, 6).map(i => `<tr><td class="strong">${i.name}</td><td style="color:var(--red)">${fmt(i.stock, 1)} ${i.recipe_unit}</td><td>${fmt(i.min_stock, 1)} ${i.recipe_unit}</td></tr>`).join('')
            : '<tr><td colspan="3" style="text-align:center;padding:20px;color:var(--green)">All stock OK</td></tr>'
          }</tbody>
          </table></div>
        </div>
      </div>

      <div class="card">
        <h3 style="font-size:15px;margin-bottom:14px">Top Suppliers by Spend</h3>
        ${topSuppliers.length ? topSuppliers.map(([name, amt]) => `
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:10px;font-size:12px">
            <div style="width:140px;color:var(--text2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${name}</div>
            <div style="flex:1"><div class="progress-bar"><div class="progress-fill" style="width:${(amt/maxSpend*100).toFixed(1)}%"></div></div></div>
            <div style="width:70px;text-align:right;font-weight:500">${fmtEur(amt)}</div>
          </div>`).join('')
          : '<p class="text-sm">No invoice data yet</p>'}
      </div>`;
  },

  // Each page owns its own export and reads its own `data`. Populate that
  // directly rather than calling their load(), which would try to render into
  // elements that only exist on their own page.
  async exportAll() {
    try {
      const [invoices, inventory, recipes] = await Promise.all([
        API.getInvoices(), API.getInventory(), API.getRecipes(),
      ]);
      InvoicesPage.data = invoices;
      InventoryPage.data = inventory;
      RecipesPage.data = recipes;
    } catch (e) {
      return toast('Could not load data to export: ' + e.message, 'error');
    }
    InvoicesPage.exportCSV();
    setTimeout(() => InventoryPage.exportCSV(), 300);
    setTimeout(() => RecipesPage.exportCSV(), 600);
  }
};
