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
      const [invoices, inventory, recipes, suppliers] = await Promise.all([
        API.getInvoices(), API.getInventory(), API.getRecipes(), API.getSuppliers()
      ]);
      this.renderContent(invoices, inventory, recipes, suppliers);
    } catch (e) {
      document.getElementById('dash-content').innerHTML =
        `<p style="color:var(--red)">Failed to load dashboard: ${e.message}</p>`;
    }
  },

  renderContent(invoices, inventory, recipes, suppliers) {
    const now = new Date();
    const mInvs = invoices.filter(i => {
      const d = new Date(i.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    });
    const spend = mInvs.reduce((s, i) => s + parseFloat(i.amount), 0);
    const pending = invoices.filter(i => i.status === 'Pending').length;
    const overdue = invoices.filter(i => i.status === 'Overdue').reduce((s, i) => s + parseFloat(i.amount), 0);
    const lowStock = inventory.filter(i => parseFloat(i.stock) <= parseFloat(i.min_stock));

    const spendBySupplier = {};
    invoices.forEach(i => { spendBySupplier[i.supplier] = (spendBySupplier[i.supplier] || 0) + parseFloat(i.amount); });
    const topSuppliers = Object.entries(spendBySupplier).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxSpend = topSuppliers[0]?.[1] || 1;

    document.getElementById('dash-content').innerHTML = `
      <div class="grid-4 mb-20">
        <div class="stat-card"><div class="stat-label">Monthly Invoices</div><div class="stat-value">${invoices.length}</div><div class="stat-badge badge-amber">${pending} pending</div></div>
        <div class="stat-card"><div class="stat-label">Monthly Spend</div><div class="stat-value">${fmtEur(spend)}</div><div class="stat-badge badge-red">${fmtEur(overdue)} overdue</div></div>
        <div class="stat-card"><div class="stat-label">Inventory Items</div><div class="stat-value">${inventory.length}</div><div class="stat-badge badge-red">${lowStock.length} low stock</div></div>
        <div class="stat-card"><div class="stat-label">Recipes</div><div class="stat-value">${recipes.length}</div><div class="stat-badge badge-blue">${suppliers.length} suppliers</div></div>
      </div>
      <div class="grid-2 mb-14">
        <div class="card">
          <div class="flex-between mb-14"><h3 style="font-size:15px">Recent Invoices</h3><button class="btn btn-ghost btn-sm" onclick="App.navigate('invoices')">View all</button></div>
          <table class="tbl"><thead><tr><th>Supplier</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>${invoices.slice(0,5).map(i => `<tr><td class="strong">${i.supplier}</td><td>${fmtEur(i.amount)}</td><td>${statusTag(i.status)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty-state">No invoices yet</td></tr>'}</tbody>
          </table>
        </div>
        <div class="card">
          <div class="flex-between mb-14"><h3 style="font-size:15px">Low Stock Alerts</h3><button class="btn btn-ghost btn-sm" onclick="App.navigate('inventory')">View all</button></div>
          <table class="tbl"><thead><tr><th>Item</th><th>Stock</th><th>Min</th></tr></thead>
          <tbody>${lowStock.length
            ? lowStock.map(i => `<tr><td class="strong">${i.name}</td><td style="color:var(--red)">${i.stock} ${i.unit}</td><td>${i.min_stock} ${i.unit}</td></tr>`).join('')
            : '<tr><td colspan="3" style="text-align:center;padding:20px;color:var(--green)">All stock OK</td></tr>'
          }</tbody>
          </table>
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

  exportAll() {
    InvoicesPage.exportCSV();
    setTimeout(() => InventoryPage.exportCSV(), 300);
    setTimeout(() => RecipesPage.exportCSV(), 600);
  }
};
