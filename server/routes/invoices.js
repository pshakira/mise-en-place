const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError, badRequest } = require('../lib/http');
const { num } = require('../lib/costing');
const storage = require('../lib/storage');
const extract = require('../lib/extract');
const {
  syncStockLevels,
  refreshLatestCosts,
  recordInvoiceDeliveries,
  itemIdsForInvoice,
} = require('../lib/ledger');

const HEADER_FIELDS = [
  'num', 'supplier_id', 'date', 'due', 'amount',
  'category', 'status', 'notes', 'image_key',
];

function readHeader(body) {
  return {
    num: body.num || null,
    supplier_id: body.supplier_id || null,
    date: body.date || null,
    due: body.due || null,
    amount: num(body.amount),
    category: body.category || null,
    status: body.status || 'Pending',
    notes: body.notes || null,
    image_key: body.image_key || null,
  };
}

function readLines(body) {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  return lines
    .filter(line => num(line.qty) > 0)
    .map(line => ({
      item_id: line.item_id || null,
      description: line.description || null,
      qty: num(line.qty),
      unit_price: num(line.unit_price),
    }));
}

async function insertLines(client, invoiceId, lines) {
  for (const line of lines) {
    await client.query(
      `INSERT INTO invoice_lines (invoice_id, item_id, description, qty, unit_price)
       VALUES ($1,$2,$3,$4,$5)`,
      [invoiceId, line.item_id, line.description, line.qty, line.unit_price]
    );
  }
}

// Recompute the caches that depend on this invoice: delivery movements, stock
// levels, and each item's latest purchase price.
async function reproject(client, invoiceId, extraItemIds = []) {
  await recordInvoiceDeliveries(client, invoiceId);
  const current = await itemIdsForInvoice(client, invoiceId);
  const affected = [...new Set([...current, ...extraItemIds])];
  await refreshLatestCosts(client, affected);
  await syncStockLevels(client, affected);
  return affected;
}

const LIST_SQL = `
  SELECT inv.*,
         s.name AS supplier_name,
         COALESCE(agg.lines_total, 0) AS lines_total,
         COALESCE(agg.line_count, 0)  AS line_count
    FROM invoices inv
    LEFT JOIN suppliers s ON s.id = inv.supplier_id
    LEFT JOIN (
      SELECT invoice_id, SUM(line_total) AS lines_total, COUNT(*) AS line_count
        FROM invoice_lines GROUP BY invoice_id
    ) agg ON agg.invoice_id = inv.id
`;

// The header total and the sum of the lines should agree; when they don't, the
// UI needs to say so rather than silently trusting one of them.
function decorate(row) {
  const linesTotal = num(row.lines_total);
  const amount = num(row.amount);
  return {
    ...row,
    reconciled: num(row.line_count) === 0 || Math.abs(linesTotal - amount) < 0.01,
  };
}

router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(`${LIST_SQL} ORDER BY COALESCE(inv.date, inv.created_at::date) DESC, inv.id DESC`);
    res.json(rows.map(decorate));
  } catch (err) {
    sendError(res, err);
  }
});

// Detail, including lines — the edit form and the accountant's view both need it.
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(`${LIST_SQL} WHERE inv.id = $1`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });

    const { rows: lines } = await pool.query(
      `SELECT l.*, i.name AS item_name, i.purchase_unit
         FROM invoice_lines l
         LEFT JOIN inventory i ON i.id = l.item_id
        WHERE l.invoice_id = $1
        ORDER BY l.id ASC`,
      [req.params.id]
    );
    res.json({ ...decorate(rows[0]), lines });
  } catch (err) {
    sendError(res, err);
  }
});

router.post('/', async (req, res) => {
  const header = readHeader(req.body);
  const lines = readLines(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cols = HEADER_FIELDS.join(', ');
    const params = HEADER_FIELDS.map((_, idx) => `$${idx + 1}`).join(',');
    const { rows } = await client.query(
      `INSERT INTO invoices (${cols}) VALUES (${params}) RETURNING *`,
      HEADER_FIELDS.map(field => header[field])
    );
    const invoice = rows[0];
    await insertLines(client, invoice.id, lines);
    await reproject(client, invoice.id);
    await client.query('COMMIT');
    res.status(201).json(invoice);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const header = readHeader(req.body);
  const lines = readLines(req.body);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Items on the invoice before the edit still need their caches recomputed,
    // even if this edit removes them.
    const previousItemIds = await itemIdsForInvoice(client, req.params.id);

    const assignments = HEADER_FIELDS.map((field, idx) => `${field}=$${idx + 1}`).join(', ');
    const { rows } = await client.query(
      `UPDATE invoices SET ${assignments}, updated_at=NOW()
        WHERE id=$${HEADER_FIELDS.length + 1} RETURNING *`,
      [...HEADER_FIELDS.map(field => header[field]), req.params.id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Not found' });
    }

    // Delivery movements cascade from invoice_lines, so this clears them too.
    await client.query('DELETE FROM invoice_lines WHERE invoice_id=$1', [req.params.id]);
    await insertLines(client, req.params.id, lines);
    await reproject(client, req.params.id, previousItemIds);

    await client.query('COMMIT');
    res.json(rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const affected = await itemIdsForInvoice(client, req.params.id);
    await client.query('DELETE FROM invoices WHERE id=$1', [req.params.id]);
    await refreshLatestCosts(client, affected);
    await syncStockLevels(client, affected);
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

// Suggest an inventory item for an extracted line, by SKU or by name overlap.
// Deliberately conservative and always shown as a suggestion — the user confirms
// every line before anything is saved.
function suggestItem(description, items) {
  const text = (description || '').toLowerCase().trim();
  if (text.length < 3) return null;

  const bySku = items.find(i => i.sku && text.includes(i.sku.toLowerCase()));
  if (bySku) return bySku.id;

  const matches = items
    .filter(i => i.name && i.name.length >= 3 && text.includes(i.name.toLowerCase()))
    .sort((a, b) => b.name.length - a.name.length);
  return matches.length ? matches[0].id : null;
}

// Photograph -> draft. Writes nothing: the response is a suggestion the user
// reviews in the invoice form and then saves through POST / like any other.
router.post('/extract', async (req, res) => {
  const { image_base64, media_type } = req.body;
  try {
    if (!extract.isConfigured()) {
      return res.status(501).json({
        error: 'Invoice extraction is not configured. Set ANTHROPIC_API_KEY to enable it.',
      });
    }
    if (!image_base64) throw badRequest('image_base64 is required.');

    // Accept a data: URI as well as a bare payload.
    const payload = String(image_base64).replace(/^data:[^;]+;base64,/, '');
    const { draft, usage } = await extract.extractInvoice(payload, media_type);

    let imageKey = null;
    if (storage.isEnabled()) {
      imageKey = await storage.put(Buffer.from(payload, 'base64'), media_type);
    }

    const { rows: suppliers } = await pool.query('SELECT id, name FROM suppliers');
    const { rows: items } = await pool.query('SELECT id, name, sku FROM inventory');

    const supplierName = (draft.supplier_name || '').toLowerCase().trim();
    const supplierMatch = supplierName
      ? suppliers.find(s => s.name.toLowerCase().trim() === supplierName)
      : null;

    res.json({
      draft: {
        ...draft,
        lines: (draft.lines || []).map(line => ({
          ...line,
          suggested_item_id: suggestItem(line.description, items),
        })),
      },
      supplier_id: supplierMatch ? supplierMatch.id : null,
      supplier_unmatched: Boolean(supplierName) && !supplierMatch,
      image_key: imageKey,
      usage,
    });
  } catch (err) {
    sendError(res, err);
  }
});

// Serves a stored invoice photo. The key shape is validated inside the storage
// adapter before any filesystem access.
router.get('/image/:key', (req, res) => {
  try {
    const file = storage.get(req.params.key);
    if (!file) return res.status(404).json({ error: 'Image not found' });
    res.set('Content-Type', file.mediaType);
    res.send(file.buffer);
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
