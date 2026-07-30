const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError } = require('../lib/http');
const { num } = require('../lib/costing');

// Supplier price-change detection (PRD M3, the owner's first-release priority).
//
// This is a query over invoice_lines, not a separate store: the price history it
// needs is the same data the accountant's invoice detail needs. Comparison is
// per (item, supplier) — two suppliers quoting different prices for the same item
// is normal and is not a change.
router.get('/changes', async (req, res) => {
  const threshold = num(req.query.threshold); // percent; 0 shows every change
  try {
    const { rows } = await pool.query(
      `WITH priced AS (
         SELECT l.item_id,
                inv.supplier_id,
                l.unit_price,
                COALESCE(inv.date, inv.created_at::date) AS priced_on,
                inv.id   AS invoice_id,
                inv.num  AS invoice_num,
                ROW_NUMBER() OVER (
                  PARTITION BY l.item_id, inv.supplier_id
                  ORDER BY COALESCE(inv.date, inv.created_at::date) DESC, l.id DESC
                ) AS rn
           FROM invoice_lines l
           JOIN invoices inv ON inv.id = l.invoice_id
          WHERE l.item_id IS NOT NULL AND inv.supplier_id IS NOT NULL
       )
       SELECT i.id            AS item_id,
              i.name          AS item_name,
              i.purchase_unit,
              s.id            AS supplier_id,
              s.name          AS supplier_name,
              curr.unit_price AS current_price,
              curr.priced_on  AS current_date,
              curr.invoice_id AS current_invoice_id,
              curr.invoice_num AS current_invoice_num,
              prev.unit_price AS previous_price,
              prev.priced_on  AS previous_date,
              (curr.unit_price - prev.unit_price) AS delta,
              CASE WHEN prev.unit_price > 0
                   THEN (curr.unit_price - prev.unit_price) / prev.unit_price * 100
                   ELSE NULL END AS delta_percent
         FROM priced curr
         JOIN priced prev
           ON prev.item_id = curr.item_id
          AND prev.supplier_id = curr.supplier_id
          AND prev.rn = 2
         JOIN inventory i ON i.id = curr.item_id
         JOIN suppliers s ON s.id = curr.supplier_id
        WHERE curr.rn = 1
          AND curr.unit_price <> prev.unit_price
          AND (
            $1::numeric <= 0
            OR (prev.unit_price > 0
                AND ABS((curr.unit_price - prev.unit_price) / prev.unit_price * 100) >= $1::numeric)
          )
        ORDER BY ABS(
          CASE WHEN prev.unit_price > 0
               THEN (curr.unit_price - prev.unit_price) / prev.unit_price * 100
               ELSE 0 END
        ) DESC`,
      [threshold]
    );
    res.json(rows);
  } catch (err) {
    sendError(res, err);
  }
});

// Full price history for one item, across suppliers.
router.get('/history/:itemId', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT l.id,
              l.unit_price,
              l.qty,
              COALESCE(inv.date, inv.created_at::date) AS priced_on,
              inv.id  AS invoice_id,
              inv.num AS invoice_num,
              s.name  AS supplier_name
         FROM invoice_lines l
         JOIN invoices inv ON inv.id = l.invoice_id
         LEFT JOIN suppliers s ON s.id = inv.supplier_id
        WHERE l.item_id = $1
        ORDER BY COALESCE(inv.date, inv.created_at::date) DESC, l.id DESC`,
      [req.params.itemId]
    );
    res.json(rows);
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
