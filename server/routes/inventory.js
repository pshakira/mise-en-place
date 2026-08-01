const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError } = require('../lib/http');
const { costPerRecipeUnit, num } = require('../lib/costing');
const { derivePackUnitPrice, normalizeVatRate, normalizeUnit } = require('../lib/pricing');

// Columns the client may set. stock is deliberately absent: it is derived from
// the movement ledger, so it changes through /api/stock/movements only.
const WRITABLE = [
  'name', 'category', 'purchase_unit', 'recipe_unit', 'units_per_purchase',
  'yield_percent', 'min_stock', 'cost', 'sku', 'supplier_id',
  'pack_quantity', 'pack_price', 'vat_rate',
  'cal', 'protein', 'carbs', 'fat', 'fiber', 'sodium', 'allergens', 'traces',
];

function readBody(body) {
  const packQuantity = body.pack_quantity === '' || body.pack_quantity == null
    ? null : num(body.pack_quantity);
  const packPrice = body.pack_price === '' || body.pack_price == null
    ? null : num(body.pack_price);

  // Mirrors the sheet's column E, which is a formula in 73 of 86 rows and a
  // hand-typed number in the rest. Derive when the pack is described; otherwise
  // keep whatever price per unit was entered directly.
  const derived = derivePackUnitPrice(packQuantity, packPrice);

  return {
    name: body.name,
    category: body.category,
    purchase_unit: normalizeUnit(body.purchase_unit, 'kg'),
    recipe_unit: normalizeUnit(body.recipe_unit, 'g'),
    units_per_purchase: num(body.units_per_purchase) || 1,
    yield_percent: num(body.yield_percent) || 100,
    min_stock: num(body.min_stock),
    cost: derived === null ? num(body.cost) : derived,
    pack_quantity: packQuantity,
    pack_price: packPrice,
    vat_rate: normalizeVatRate(body.vat_rate),
    sku: body.sku,
    supplier_id: body.supplier_id || null,
    cal: num(body.cal),
    protein: num(body.protein),
    carbs: num(body.carbs),
    fat: num(body.fat),
    fiber: num(body.fiber),
    sodium: num(body.sodium),
    allergens: body.allergens || [],
    traces: body.traces || [],
  };
}

// Adds the derived cost per recipe unit — the number that actually drives recipe
// costing, and the one worth showing next to the raw purchase price.
//
// cost_source tells the UI which of the three writers currently owns `cost`, so
// a screen can explain why a number it did not accept is showing:
//   invoice — the latest invoice line set it, and it wins over manual entry
//   pack    — derived from pack size and pack price, the sheet's formula
//   manual  — typed in directly, as the sheet's 12 formula-less rows do
function decorate(row) {
  const fromPack = derivePackUnitPrice(row.pack_quantity, row.pack_price);
  const matchesPack = fromPack !== null && Math.abs(fromPack - num(row.cost)) < 1e-9;

  return {
    ...row,
    cost_per_recipe_unit: costPerRecipeUnit(row),
    pack_unit_price: fromPack,
    cost_source: fromPack === null ? 'manual' : (matchesPack ? 'pack' : 'invoice'),
    low_stock: num(row.stock) <= num(row.min_stock),
  };
}

router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT i.*, s.name AS supplier_name
        FROM inventory i
        LEFT JOIN suppliers s ON i.supplier_id = s.id
       ORDER BY i.name ASC
    `);
    res.json(rows.map(decorate));
  } catch (err) {
    sendError(res, err);
  }
});

router.post('/', async (req, res) => {
  const data = readBody(req.body);
  const cols = WRITABLE.join(', ');
  const params = WRITABLE.map((_, idx) => `$${idx + 1}`).join(',');
  try {
    const { rows } = await pool.query(
      `INSERT INTO inventory (${cols}) VALUES (${params}) RETURNING *`,
      WRITABLE.map(col => data[col])
    );
    res.status(201).json(decorate(rows[0]));
  } catch (err) {
    sendError(res, err);
  }
});

router.put('/:id', async (req, res) => {
  const data = readBody(req.body);
  const assignments = WRITABLE.map((col, idx) => `${col}=$${idx + 1}`).join(', ');
  try {
    const { rows } = await pool.query(
      `UPDATE inventory SET ${assignments}, updated_at=NOW()
        WHERE id=$${WRITABLE.length + 1} RETURNING *`,
      [...WRITABLE.map(col => data[col]), req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(decorate(rows[0]));
  } catch (err) {
    sendError(res, err);
  }
});

// Both invoice_lines and recipe_ingredients reference inventory with RESTRICT.
// Silently dropping an item out of a recipe would change that recipe's cost
// without anyone deciding to, so the request is refused with the reason.
router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT (SELECT COUNT(*)::int FROM invoice_lines WHERE item_id=$1)      AS lines,
              (SELECT COUNT(*)::int FROM recipe_ingredients WHERE item_id=$1) AS ingredients`,
      [req.params.id]
    );
    const { lines, ingredients } = rows[0];
    if (lines > 0 || ingredients > 0) {
      const parts = [];
      if (lines) parts.push(`${lines} invoice line(s)`);
      if (ingredients) parts.push(`${ingredients} recipe(s)`);
      return res.status(409).json({
        error: `This item is used by ${parts.join(' and ')}. Remove it there first.`,
      });
    }
    await pool.query('DELETE FROM inventory WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
