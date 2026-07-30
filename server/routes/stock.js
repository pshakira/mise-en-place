const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError, badRequest } = require('../lib/http');
const { num } = require('../lib/costing');
const { syncStockLevels } = require('../lib/ledger');

const KINDS = ['delivery', 'prep', 'waste', 'stocktake'];

// GET movement history. ?item_id= scopes to one item; ?limit= caps the result.
router.get('/movements', async (req, res) => {
  const limit = Math.min(num(req.query.limit) || 200, 1000);
  const itemId = req.query.item_id ? num(req.query.item_id) : null;
  try {
    const { rows } = await pool.query(
      `SELECT m.*, i.name AS item_name, i.recipe_unit
         FROM stock_movements m
         JOIN inventory i ON i.id = m.item_id
        WHERE ($1::int IS NULL OR m.item_id = $1::int)
        ORDER BY m.occurred_at DESC, m.id DESC
        LIMIT $2`,
      [itemId, limit]
    );
    res.json(rows);
  } catch (err) {
    sendError(res, err);
  }
});

// POST a movement.
//
// prep and waste always reduce stock, so their sign is forced rather than
// trusted — a positive "waste" would quietly inflate stock.
// A stocktake takes `counted` (the absolute level you counted) and stores the
// correction it applied, which keeps stock = SUM(qty) true for every row.
router.post('/movements', async (req, res) => {
  const { item_id, kind, note, occurred_at } = req.body;
  const client = await pool.connect();
  try {
    if (!item_id) throw badRequest('item_id is required.');
    if (!KINDS.includes(kind)) {
      throw badRequest(`kind must be one of: ${KINDS.join(', ')}.`);
    }

    await client.query('BEGIN');

    const { rows: itemRows } = await client.query(
      'SELECT id, stock, recipe_unit FROM inventory WHERE id = $1 FOR UPDATE',
      [item_id]
    );
    if (!itemRows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Inventory item not found' });
    }

    let qty;
    let movementNote = note || null;

    if (kind === 'stocktake') {
      if (req.body.counted === undefined || req.body.counted === null) {
        throw badRequest('A stocktake needs the counted level in `counted`.');
      }
      const counted = num(req.body.counted);
      const current = num(itemRows[0].stock);
      qty = counted - current;
      const prefix = `Counted ${counted} ${itemRows[0].recipe_unit} (was ${current})`;
      movementNote = movementNote ? `${prefix}. ${movementNote}` : prefix;
    } else {
      const magnitude = Math.abs(num(req.body.qty));
      if (magnitude === 0) throw badRequest('qty must be non-zero.');
      qty = kind === 'delivery' ? magnitude : -magnitude;
    }

    const { rows } = await client.query(
      `INSERT INTO stock_movements (item_id, kind, qty, note, occurred_at)
       VALUES ($1,$2,$3,$4,COALESCE($5::timestamptz, NOW())) RETURNING *`,
      [item_id, kind, qty, movementNote, occurred_at || null]
    );

    await syncStockLevels(client, [Number(item_id)]);

    const { rows: updated } = await client.query(
      'SELECT stock FROM inventory WHERE id = $1',
      [item_id]
    );

    await client.query('COMMIT');
    res.status(201).json({ movement: rows[0], stock: updated[0].stock });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

module.exports = router;
