# Mise en Place — Restaurant Back Office

A full-stack restaurant management system built with Node.js + Express + PostgreSQL.

## Features

- **Invoices** — Track distributor invoices with status, filtering, and CSV export
- **Suppliers** — Manage distributor contacts with spend tracking
- **Inventory** — Stock levels, costs, nutritional info (per 100g), and EU allergen tracking
- **Recipes** — Build dishes, auto-calculate nutrition per serving, cost per serving, and gross margin

---

## Local Development

### Prerequisites
- Node.js 18+
- A PostgreSQL database (Supabase free tier recommended)

### 1. Clone and install

```bash
git clone <your-repo-url>
cd mise-en-place
npm install
```

### 2. Set up environment variables

```bash
cp .env.example .env
```

Edit `.env` and fill in your `DATABASE_URL`. Get a free Postgres database at:
- **Supabase**: https://supabase.com → New project → Settings → Database → Connection string (URI mode)

### 3. Run locally

```bash
npm run dev   # development with auto-reload
npm start     # production
```

Open http://localhost:3000

The server auto-creates all database tables on first run — no migrations needed.

---

## Deployment

### Option A: Railway (recommended — easiest)

1. Push your code to a GitHub repo
2. Go to https://railway.app → New Project → Deploy from GitHub
3. Select your repo
4. In the Railway dashboard, go to **Variables** and add:
   - `DATABASE_URL` — your Supabase connection string
   - `NODE_ENV` — `production`
5. Railway detects `railway.json` and deploys automatically
6. Your app gets a public URL like `https://mise-en-place-production.up.railway.app`

**Add a Supabase database on Railway:**
- In your project, click **+ New** → **Database** → **Add PostgreSQL**
- Railway auto-injects `DATABASE_URL` — no manual copy needed

### Option B: Render

1. Push to GitHub
2. Go to https://render.com → New → Web Service
3. Connect your repo
4. Settings:
   - Build command: `npm install`
   - Start command: `node server/index.js`
5. Add environment variable: `DATABASE_URL`
6. Click Deploy

### Option C: Fly.io

```bash
npm install -g flyctl
fly auth login
fly launch
fly secrets set DATABASE_URL="your_connection_string"
fly deploy
```

---

## Project Structure

```
mise-en-place/
├── server/
│   ├── index.js          # Express app entry point
│   ├── db.js             # Database connection + schema init
│   └── routes/
│       ├── invoices.js   # CRUD for invoices
│       ├── suppliers.js  # CRUD for suppliers
│       ├── inventory.js  # CRUD for inventory items
│       └── recipes.js    # CRUD for recipes + ingredients
├── public/
│   ├── index.html        # Single-page app shell
│   ├── css/
│   │   └── main.css      # All styles
│   └── js/
│       ├── api.js        # All API fetch calls
│       ├── utils.js      # Shared helpers (toast, modal, CSV, nutrition calc)
│       ├── app.js        # Router and init
│       └── pages/
│           ├── dashboard.js
│           ├── invoices.js
│           ├── suppliers.js
│           ├── inventory.js
│           └── recipes.js
├── .env.example          # Environment variable template
├── railway.json          # Railway deployment config
└── package.json
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/suppliers` | List all suppliers |
| POST | `/api/suppliers` | Create supplier |
| PUT | `/api/suppliers/:id` | Update supplier |
| DELETE | `/api/suppliers/:id` | Delete supplier |
| GET | `/api/invoices` | List all invoices |
| POST | `/api/invoices` | Create invoice |
| PUT | `/api/invoices/:id` | Update invoice |
| DELETE | `/api/invoices/:id` | Delete invoice |
| GET | `/api/inventory` | List all items (with supplier name joined) |
| POST | `/api/inventory` | Create item |
| PUT | `/api/inventory/:id` | Update item |
| PATCH | `/api/inventory/:id/stock` | Quick stock update |
| DELETE | `/api/inventory/:id` | Delete item |
| GET | `/api/recipes` | List all recipes with ingredients |
| POST | `/api/recipes` | Create recipe + ingredients (transactional) |
| PUT | `/api/recipes/:id` | Update recipe + replace ingredients |
| DELETE | `/api/recipes/:id` | Delete recipe (cascades ingredients) |
| GET | `/api/health` | Health check |

---

## Future Improvements

- User authentication (JWT + bcrypt) for multi-staff access
- Image upload for invoice scanning (Anthropic Vision API)
- Stock movement history / audit log
- PDF export for nutrition labels and recipe cards
- Weekly cost reports by category
- Mobile-responsive layout
