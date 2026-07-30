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
