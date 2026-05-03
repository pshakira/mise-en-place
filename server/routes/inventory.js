const express = require('express');
const router = express.Router();
const { pool } = require('../db');

// GET all inventory items
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT i.*, s.name AS supplier_name
      FROM inventory i
      LEFT JOIN suppliers s ON i.supplier_id = s.id
      ORDER BY i.name ASC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create item
router.post('/', async (req, res) => {
  const { name, category, unit, stock, min_stock, cost, sku, supplier_id,
          cal, protein, carbs, fat, fiber, sodium, allergens } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO inventory
        (name, category, unit, stock, min_stock, cost, sku, supplier_id,
         cal, protein, carbs, fat, fiber, sodium, allergens)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
      [name, category, unit, stock, min_stock, cost, sku, supplier_id || null,
       cal, protein, carbs, fat, fiber, sodium, allergens || []]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update item
router.put('/:id', async (req, res) => {
  const { name, category, unit, stock, min_stock, cost, sku, supplier_id,
          cal, protein, carbs, fat, fiber, sodium, allergens } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE inventory SET
        name=$1, category=$2, unit=$3, stock=$4, min_stock=$5, cost=$6,
        sku=$7, supplier_id=$8, cal=$9, protein=$10, carbs=$11, fat=$12,
        fiber=$13, sodium=$14, allergens=$15, updated_at=NOW()
       WHERE id=$16 RETURNING *`,
      [name, category, unit, stock, min_stock, cost, sku, supplier_id || null,
       cal, protein, carbs, fat, fiber, sodium, allergens || [], req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH update stock only (quick stock adjustment)
router.patch('/:id/stock', async (req, res) => {
  const { stock } = req.body;
  try {
    const { rows } = await pool.query(
      'UPDATE inventory SET stock=$1, updated_at=NOW() WHERE id=$2 RETURNING *',
      [stock, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE item
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM inventory WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
