-- 001_baseline.sql — full schema for the PRD revision.
--
-- This replaces the old CREATE TABLE IF NOT EXISTS block in db.js. There was no
-- production data when this was written, so the baseline restructures freely
-- rather than carrying the previous shape forward.
--
-- Conventions established here:
--   * inventory.cost        is per PURCHASE unit (latest purchase price, PRD §6)
--   * inventory.stock       is in RECIPE units, and is a cached projection of
--                           stock_movements — the ledger is the source of truth
--   * recipe_ingredients.qty is RECIPE units for an inventory item, and SERVINGS
--                            for a sub-recipe component
--   * nutrition columns     are per 100 recipe units
--
-- Requires PostgreSQL 12+ (generated column on invoice_lines.line_total).

CREATE TABLE suppliers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT,
  contact     TEXT,
  phone       TEXT,
  email       TEXT,
  terms       TEXT,
  address     TEXT,
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Price history per supplier is meaningless if the same supplier can exist twice
-- under different capitalisation. This is the constraint behind PRD M2.
CREATE UNIQUE INDEX suppliers_name_unique ON suppliers (lower(name));

CREATE TABLE inventory (
  id                 SERIAL PRIMARY KEY,
  name               TEXT NOT NULL,
  category           TEXT,

  -- Unit model (PRD M4): buy in purchase_unit, cook in recipe_unit.
  purchase_unit      TEXT NOT NULL DEFAULT 'kg',
  recipe_unit        TEXT NOT NULL DEFAULT 'g',
  units_per_purchase NUMERIC NOT NULL DEFAULT 1000 CHECK (units_per_purchase > 0),

  -- Yield (PRD M5): as-purchased -> edible. Applied to cost, not to nutrition:
  -- the per-100 figures already describe the edible portion.
  yield_percent      NUMERIC NOT NULL DEFAULT 100
                     CHECK (yield_percent > 0 AND yield_percent <= 100),

  stock              NUMERIC NOT NULL DEFAULT 0,  -- recipe units, from the ledger
  min_stock          NUMERIC NOT NULL DEFAULT 0,  -- recipe units
  cost               NUMERIC NOT NULL DEFAULT 0,  -- per purchase unit, latest price
  sku                TEXT,
  supplier_id        INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,

  -- Per 100 recipe units.
  cal                NUMERIC NOT NULL DEFAULT 0,
  protein            NUMERIC NOT NULL DEFAULT 0,
  carbs              NUMERIC NOT NULL DEFAULT 0,
  fat                NUMERIC NOT NULL DEFAULT 0,
  fiber              NUMERIC NOT NULL DEFAULT 0,
  sodium             NUMERIC NOT NULL DEFAULT 0,

  allergens          TEXT[] NOT NULL DEFAULT '{}',
  traces             TEXT[] NOT NULL DEFAULT '{}',  -- "may contain" (PRD M8)

  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX inventory_supplier_idx ON inventory (supplier_id);

CREATE TABLE invoices (
  id          SERIAL PRIMARY KEY,
  num         TEXT,
  -- Real foreign key, replacing the old free-text column (PRD M2).
  -- RESTRICT, not SET NULL: losing the supplier link would silently destroy the
  -- price history that change detection depends on.
  supplier_id INTEGER REFERENCES suppliers(id) ON DELETE RESTRICT,
  date        DATE,
  due         DATE,
  amount      NUMERIC NOT NULL DEFAULT 0,  -- header total, reconciled against lines
  category    TEXT,
  status      TEXT NOT NULL DEFAULT 'Pending',
  notes       TEXT,
  image_key   TEXT,                        -- stored photo of the paper invoice
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX invoices_supplier_idx ON invoices (supplier_id);
CREATE INDEX invoices_date_idx ON invoices (date);

-- The load-bearing table (PRD M1). Price history is a query over this; there is
-- no separate price store.
CREATE TABLE invoice_lines (
  id          SERIAL PRIMARY KEY,
  invoice_id  INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  -- Nullable so non-stock lines (delivery charges, deposits) can be recorded.
  -- RESTRICT so an item with purchase history cannot be deleted out from under it.
  item_id     INTEGER REFERENCES inventory(id) ON DELETE RESTRICT,
  description TEXT,
  qty         NUMERIC NOT NULL CHECK (qty > 0),  -- purchase units
  unit_price  NUMERIC NOT NULL CHECK (unit_price >= 0),  -- per purchase unit
  line_total  NUMERIC GENERATED ALWAYS AS (qty * unit_price) STORED
);

CREATE INDEX invoice_lines_invoice_idx ON invoice_lines (invoice_id);
CREATE INDEX invoice_lines_item_idx ON invoice_lines (item_id);

CREATE TABLE recipes (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  category     TEXT,
  servings     INTEGER NOT NULL DEFAULT 4 CHECK (servings > 0),
  time_minutes INTEGER NOT NULL DEFAULT 0,
  price        NUMERIC,
  description  TEXT,
  instructions TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- An ingredient is either an inventory item or another recipe (PRD M7).
CREATE TABLE recipe_ingredients (
  id                  SERIAL PRIMARY KEY,
  recipe_id           INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  item_id             INTEGER REFERENCES inventory(id) ON DELETE RESTRICT,
  component_recipe_id INTEGER REFERENCES recipes(id) ON DELETE RESTRICT,
  -- Recipe units when item_id is set; servings of the sub-recipe otherwise.
  qty                 NUMERIC NOT NULL CHECK (qty > 0),

  CONSTRAINT recipe_ingredient_one_target CHECK (
    (item_id IS NOT NULL AND component_recipe_id IS NULL) OR
    (item_id IS NULL AND component_recipe_id IS NOT NULL)
  ),
  -- Direct self-reference. Deeper cycles are rejected in the application layer,
  -- which can report the offending path.
  CONSTRAINT recipe_ingredient_not_self CHECK (
    component_recipe_id IS NULL OR component_recipe_id <> recipe_id
  )
);

CREATE INDEX recipe_ingredients_recipe_idx ON recipe_ingredients (recipe_id);
CREATE INDEX recipe_ingredients_item_idx ON recipe_ingredients (item_id);
CREATE INDEX recipe_ingredients_component_idx ON recipe_ingredients (component_recipe_id);

-- Movement ledger (PRD M6). Service does not deplete stock, so variance between
-- the ledger and a physical count is expected, not an error.
CREATE TABLE stock_movements (
  id              SERIAL PRIMARY KEY,
  item_id         INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL CHECK (kind IN ('delivery', 'prep', 'waste', 'stocktake')),
  -- Signed delta in recipe units. A stocktake stores the correction it applied,
  -- so stock is always SUM(qty) and history stays reconstructible.
  qty             NUMERIC NOT NULL,
  invoice_line_id INTEGER REFERENCES invoice_lines(id) ON DELETE CASCADE,
  note            TEXT,
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stock_movements_item_idx ON stock_movements (item_id, occurred_at DESC);
CREATE INDEX stock_movements_line_idx ON stock_movements (invoice_line_id);
