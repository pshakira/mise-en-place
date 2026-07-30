const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError } = require('../lib/http');

const DUPLICATE = {
  '23505': 'A supplier with that name already exists.',
};

// GET all suppliers, with spend and invoice count from the real foreign key
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT s.*,
             COALESCE(agg.invoice_count, 0) AS invoice_count,
             COALESCE(agg.total_spend, 0)   AS total_spend
        FROM suppliers s
        LEFT JOIN (
          SELECT supplier_id, COUNT(*) AS invoice_count, SUM(amount) AS total_spend
            FROM invoices
           WHERE supplier_id IS NOT NULL
           GROUP BY supplier_id
        ) agg ON agg.supplier_id = s.id
       ORDER BY s.name ASC
    `);
    res.json(rows);
  } catch (err) {
    sendError(res, err);
  }
});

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
    sendError(res, err, DUPLICATE);
  }
});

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
    sendError(res, err, DUPLICATE);
  }
});

// Invoices reference suppliers with ON DELETE RESTRICT — deleting a supplier
// would take its price history with it, so the request is refused with a count.
router.delete('/:id', async (req, res) => {
  try {
    const { rows: refs } = await pool.query(
      'SELECT COUNT(*)::int AS n FROM invoices WHERE supplier_id = $1',
      [req.params.id]
    );
    if (refs[0].n > 0) {
      return res.status(409).json({
        error: `This supplier has ${refs[0].n} invoice(s). Delete or reassign them first — ` +
               'removing the supplier would destroy their price history.',
      });
    }
    await pool.query('DELETE FROM suppliers WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
