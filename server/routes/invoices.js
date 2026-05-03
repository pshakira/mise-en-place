const express = require('express');
const router = express.Router();
const { pool } = require('../db');

// GET all invoices
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM invoices ORDER BY created_at DESC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create invoice
router.post('/', async (req, res) => {
  const { num, supplier, date, due, amount, category, status, notes } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO invoices (num, supplier, date, due, amount, category, status, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [num, supplier, date || null, due || null, amount, category, status, notes]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update invoice
router.put('/:id', async (req, res) => {
  const { num, supplier, date, due, amount, category, status, notes } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE invoices SET num=$1, supplier=$2, date=$3, due=$4, amount=$5,
       category=$6, status=$7, notes=$8, updated_at=NOW()
       WHERE id=$9 RETURNING *`,
      [num, supplier, date || null, due || null, amount, category, status, notes, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE invoice
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM invoices WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
