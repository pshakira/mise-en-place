const PAGES = {
  dashboard: DashboardPage,
  invoices:  InvoicesPage,
  suppliers: SuppliersPage,
  prices:    PricesPage,
  inventory: InventoryPage,
  recipes:   RecipesPage,
};

const App = {
  currentPage: null,

  async navigate(page) {
    this.currentPage = page;

    // Update nav
    document.querySelectorAll('.nav-item').forEach(el => {
      el.classList.toggle('active', el.dataset.page === page);
    });

    // Render page shell
    const main = document.getElementById('main-content');
    main.innerHTML = PAGES[page].render();

    // Load data
    await PAGES[page].load();

    // Saving on one page changes the counts on another, so refresh after the
    // page has loaded rather than only at startup.
    this.refreshBadges();
  },

  // Counts of things that need a decision, shown against the page that resolves
  // them: invoices whose lines don't add up, supplier prices that rose, items at
  // or below their minimum. A page with nothing outstanding shows no badge at
  // all, so a badge always means "look here".
  //
  // Three requests per navigation. Fine for one restaurant's data; if it ever
  // matters, it collapses into a single /api/summary endpoint.
  async refreshBadges() {
    const set = (id, count, tone) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = count;
      el.className = 'nav-badge' + (count ? ` ${tone}` : ' hidden');
    };
    try {
      const [invoices, rises, inventory] = await Promise.all([
        API.getInvoices(), API.getPriceChanges(0), API.getInventory(),
      ]);
      set('badge-invoices', invoices.filter(i => !i.reconciled).length, 'badge-alert');
      set('badge-prices', rises.filter(c => parseFloat(c.delta) > 0).length, 'badge-warn');
      set('badge-inventory', inventory.filter(i => i.low_stock).length, 'badge-warn');
    } catch {
      // Badges are a convenience; a failure here must not block navigation.
    }
  },

  async checkHealth() {
    try {
      await fetch('/api/health');
      document.getElementById('connection-status').className = 'conn-ok';
      document.getElementById('connection-status').textContent = '● Connected';
    } catch {
      document.getElementById('connection-status').className = 'conn-err';
      document.getElementById('connection-status').textContent = '● Offline';
    }
  },

  init() {
    // Wire up nav clicks
    document.querySelectorAll('.nav-item[data-page]').forEach(el => {
      el.addEventListener('click', () => this.navigate(el.dataset.page));
    });

    // Health check every 30s
    this.checkHealth();
    setInterval(() => this.checkHealth(), 30000);

    // Start on dashboard
    this.navigate('dashboard');
  }
};

document.addEventListener('DOMContentLoaded', () => App.init());
