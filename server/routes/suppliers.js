const express = require('express');
const router = express.Router();
const { pool } = require('../db');

// GET all suppliers
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM suppliers ORDER BY name ASC');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create supplier
router.post('/', async (req, res) => {
  const { name, category, contact, phone, email, terms, address, notes } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO suppliers (name, category, contact, phone, email, terms, address, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [name, category, contact, phone, email, terms, address, notes]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT update supplier
router.put('/:id', async (req, res) => {
  const { name, category, contact, phone, email, terms, address, notes } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE suppliers SET name=$1, category=$2, contact=$3, phone=$4, email=$5,
       terms=$6, address=$7, notes=$8, updated_at=NOW()
       WHERE id=$9 RETURNING *`,
      [name, category, contact, phone, email, terms, address, notes, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE supplier
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM suppliers WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
