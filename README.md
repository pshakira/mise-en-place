# Mise en Place — Restaurant Back Office

A full-stack restaurant management system built with Node.js + Express + PostgreSQL.

Built to [docs/PRD.md](docs/PRD.md). That document is the reference for why the
domain rules are what they are; this one covers running it.

## Features

- **Invoices** — Line-item detail, supplier foreign key, photo capture with
  reviewed extraction, CSV export
- **Price changes** — Detects when a supplier's price for an item moves against
  their previous invoice
- **Suppliers** — Distributor contacts with spend and invoice counts
- **Inventory** — Purchase/recipe unit conversion, yield, ledger-backed stock,
  nutrition per 100 recipe units, EU allergen and "may contain" tracking
- **Recipes** — Sub-recipes to any depth, cost per serving with yield applied,
  automatic allergen propagation, gross margin

## Domain rules worth knowing before entering data

These are decisions, not accidents. Each has consequences.

| Rule | Consequence |
|---|---|
| **Units.** An item has a purchase unit, a recipe unit, and a conversion between them. | Buy a 5 kg sack, cook in grams, enter cost per kg. No weight↔volume conversion — an item is one or the other. |
| **Pricing is entered as pack size + pack price.** Price per purchase unit is derived: `pack_price ÷ pack_quantity`. | Matches the Ingredients cost sheet's `=(1/B)*D`. Leave the pack fields empty to type a price per unit directly, as 12 of that sheet's 86 rows do. |
| **IVA is recorded, not applied.** Stored as a fraction; entry accepts `6` or `0.06`. | Recipe costing is net of tax, matching the sheet — its recipe tabs look up price per unit and never multiply by IVA. |
| **Cost is the latest purchase price.** Saving an invoice sets each item's cost from its most recent line. | A recipe's historical margin changes when an ingredient's price moves. Margins describe today's prices, never the past. **An invoice line overrides a manually derived pack price** — `cost_source` on each item says which writer currently owns the value. |
| **Yield applies to cost, not nutrition.** | At 80% yield you buy 1.25 g for every 1 g cooked, so cost per recipe unit rises. Nutrition figures already describe the edible portion. |
| **Stock lives in the ledger.** `inventory.stock` is a projection of `stock_movements`. | Stock changes through movements only — the inventory form shows it read-only. Service does not deplete stock, so variance against a physical count is expected. |
| **Sub-recipe quantities are servings.** | "2 servings of tomato sauce", not "200 g". Cost and nutrition roll up recursively. |
| **Allergens propagate upward automatically.** | Editing an ingredient updates every dish that uses it, including through sub-recipes. |

> **Allergens and nutrition are not compliance-ready.** The app propagates what
> you enter; it has not been verified against food labelling regulation, and
> nutrition is a sum of ingredient figures rather than an analysis of the
> finished dish. See [docs/PRD.md](docs/PRD.md) §12 R1 before any of it reaches a
> printed label.

---

## Local Development

### Prerequisites
- Node.js 18+
- PostgreSQL 12+ (Supabase free tier recommended)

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

`ANTHROPIC_API_KEY` is optional — without it every feature works except invoice
photo extraction, which reports that it is not configured.

### 3. Create the schema

```bash
npm run migrate
```

Migrations are numbered `.sql` files in `server/migrations/`, applied in order and
recorded in `schema_migrations`. Each runs in its own transaction.

The server refuses to start when migrations are pending rather than applying them
itself, so a stale database fails loudly instead of silently.

### 4. Run

```bash
npm run dev   # development with auto-reload
npm start     # production
```

Open http://localhost:3000

### 5. Tests

```bash
npm test
```

Unit tests for the costing engine — unit conversion, yield, sub-recipe rollup,
cycle detection, and the degenerate cases (missing references, zero servings, bad
numerics). No database or server needed.

```bash
npm run smoke
```

End-to-end against a running server: latest-price propagation, the stock ledger,
price-change detection, delete guards, and cache reprojection when an invoice is
edited or deleted. It asserts on absolute counts, so give it an empty database:

```bash
dropdb mise && createdb mise && npm run migrate
```

---

## Deployment

### Option A: Railway (recommended — easiest)

1. Push your code to a GitHub repo
2. Go to https://railway.app → New Project → Deploy from GitHub
3. Select your repo
4. In the Railway dashboard, go to **Variables** and add:
   - `DATABASE_URL` — your Supabase connection string
   - `NODE_ENV` — `production`
   - `ANTHROPIC_API_KEY` — optional, enables invoice extraction
5. Railway detects `railway.json` and deploys automatically
6. Your app gets a public URL like `https://mise-en-place-production.up.railway.app`

Run `npm run migrate` against the production database before the first deploy —
the server exits if the schema is behind.

**Add a Supabase database on Railway:**
- In your project, click **+ New** → **Database** → **Add PostgreSQL**
- Railway auto-injects `DATABASE_URL` — no manual copy needed

> **There is no authentication.** Any request that reaches the app can read and
> write everything, including supplier pricing. Keep the deployment private until
> auth is built.

> **Invoice photos need object storage in production.** `STORAGE_DRIVER=local`
> writes to the container filesystem, which Railway discards on every redeploy.
> Use `none` to discard images deliberately, or implement the object-storage
> driver in `server/lib/storage.js`.

### Option B: Render

1. Push to GitHub
2. Go to https://render.com → New → Web Service
3. Connect your repo
4. Settings:
   - Build command: `npm install && npm run migrate`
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
│   ├── db.js             # Connection pool
│   ├── migrate.js        # Migration runner (npm run migrate)
│   ├── migrations/
│   │   └── 001_baseline.sql
│   ├── lib/
│   │   ├── costing.js    # Cost + nutrition rollup, sub-recipes, cycle guard
│   │   ├── ledger.js     # Stock and latest-cost projections
│   │   ├── extract.js    # Invoice photo -> structured draft
│   │   ├── storage.js    # Invoice image storage adapter
│   │   └── http.js       # Postgres error -> HTTP status mapping
│   └── routes/
│       ├── invoices.js   # CRUD + lines + /extract + /image/:key
│       ├── suppliers.js  # CRUD with spend aggregates
│       ├── inventory.js  # CRUD (stock is read-only here)
│       ├── recipes.js    # CRUD with sub-recipes, returns computed rollups
│       ├── stock.js      # Movement ledger
│       └── prices.js     # Price-change detection + history
├── public/
│   ├── index.html        # Single-page app shell
│   ├── css/main.css
│   └── js/
│       ├── api.js        # All API fetch calls
│       ├── utils.js      # Shared helpers (toast, modal, CSV, formatting)
│       ├── app.js        # Router and init
│       └── pages/        # dashboard, invoices, suppliers, prices,
│                         # inventory, recipes
├── docs/
│   ├── PRD.md                  # Requirements this was built to
│   └── prd-intake-prompt.md    # Interview that produced the PRD
├── .env.example
├── railway.json
└── package.json
```

**Costing runs on the server only.** `server/lib/costing.js` is the single
implementation; the browser displays the `computed` block each recipe carries. The
previous in-browser `calcNutrition()` was removed rather than kept in sync.

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/suppliers` | List suppliers with spend and invoice count |
| POST | `/api/suppliers` | Create supplier (names are unique, case-insensitive) |
| PUT | `/api/suppliers/:id` | Update supplier |
| DELETE | `/api/suppliers/:id` | Delete — refused if invoices reference it |
| GET | `/api/invoices` | List with lines total and reconciliation flag |
| GET | `/api/invoices/:id` | One invoice, including its line items |
| POST | `/api/invoices` | Create invoice + lines; sets latest costs, records deliveries |
| PUT | `/api/invoices/:id` | Update invoice, replacing its lines and movements |
| DELETE | `/api/invoices/:id` | Delete invoice, lines, movements; recomputes costs |
| POST | `/api/invoices/extract` | Photo → draft for review. Writes nothing. |
| GET | `/api/invoices/image/:key` | Stored invoice photo |
| GET | `/api/inventory` | List with derived cost per recipe unit |
| POST | `/api/inventory` | Create item |
| PUT | `/api/inventory/:id` | Update item (not stock) |
| DELETE | `/api/inventory/:id` | Delete — refused if used by invoices or recipes |
| GET | `/api/stock/movements` | Movement history (`?item_id=`, `?limit=`) |
| POST | `/api/stock/movements` | Record delivery / prep / waste / stocktake |
| GET | `/api/prices/changes` | Price changes per item+supplier (`?threshold=`) |
| GET | `/api/prices/history/:itemId` | Every recorded price for an item |
| GET | `/api/recipes` | List with computed cost, nutrition, allergens, margin |
| POST | `/api/recipes` | Create recipe + ingredients (rejects cycles) |
| PUT | `/api/recipes/:id` | Update recipe + replace ingredients |
| DELETE | `/api/recipes/:id` | Delete — refused if used as a sub-recipe |
| GET | `/api/health` | Health check |

`PATCH /api/inventory/:id/stock` was removed: stock is derived from the ledger,
so a direct write would be overwritten by the next recomputation. Use
`POST /api/stock/movements`.

---

## Not built

Deliberately out of scope, with the reason:

- **Statutory label output** — blocked on the compliance question in
  [docs/PRD.md](docs/PRD.md) §12 R1, not on engineering.
- **Object storage driver** — needs an account and credentials.
- **Authentication and multi-tenancy** — a decision recorded in the PRD, not an
  oversight. Every table is single-org, so adding it later is a migration.
- **Weighted-average or FIFO costing** — latest price only. The movement ledger
  records deliveries, so upgrading later is a computation change, not a data one.
- **Credit notes, part-payment, VAT fields** — open pending the accountant's
  actual requirements.
- **Frontend tests** — the costing engine and the API are covered (`npm test`,
  `npm run smoke`); the page modules are not.
