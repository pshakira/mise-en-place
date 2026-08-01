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

// Two accepted shapes, because the sheet and the original API describe a line
// from opposite ends:
//
//   sheet    units_on_invoice (H) + line_total (J)  -> qty and unit_price derived
//   original qty + unit_price                       -> line_total derived
//
// Either way qty and unit_price end up stored, so the stock ledger and
// price-change detection keep working unchanged.
function readLines(body) {
  const lines = Array.isArray(body.lines) ? body.lines : [];
  return lines
    .map(line => ({
      item_id: line.item_id || null,
      description: line.description || null,
      units_on_invoice: line.units_on_invoice == null || line.units_on_invoice === ''
        ? null : num(line.units_on_invoice),
      qty: line.qty == null || line.qty === '' ? null : num(line.qty),
      unit_price: line.unit_price == null || line.unit_price === ''
        ? null : num(line.unit_price),
      line_total: line.line_total == null || line.line_total === ''
        ? null : num(line.line_total),
      discount_percent: line.discount_percent == null || line.discount_percent === ''
        ? null : num(line.discount_percent),
    }))
    .filter(line => num(line.units_on_invoice) > 0 || num(line.qty) > 0);
}

// Fills in whichever of qty / unit_price / line_total was not supplied.
// Needs the database because the sheet's "Weight per unit" is a lookup into the
// item master — here, inventory.pack_quantity.
async function resolveLines(client, lines) {
  const itemIds = [...new Set(lines.map(l => l.item_id).filter(Boolean))];
  const packs = new Map();
  if (itemIds.length) {
    const { rows } = await client.query(
      'SELECT id, pack_quantity FROM inventory WHERE id = ANY($1::int[])',
      [itemIds]
    );
    for (const row of rows) packs.set(row.id, row.pack_quantity);
  }

  return lines.map(line => {
    // Sheet column I: total weight = weight per unit x units on the invoice.
    // An item with no recorded pack size counts as one purchase unit per pack,
    // which keeps the arithmetic honest instead of silently producing zero.
    const packSize = num(packs.get(line.item_id)) || 1;
    const qty = line.units_on_invoice != null
      ? line.units_on_invoice * packSize
      : num(line.qty);

    // Sheet column J is typed; the original shape derives it instead.
    const lineTotal = line.line_total != null
      ? line.line_total
      : qty * num(line.unit_price);

    // Sheet column K.
    const unitPrice = qty > 0 ? lineTotal / qty : 0;

    return { ...line, qty, line_total: lineTotal, unit_price: unitPrice };
  });
}

async function insertLines(client, invoiceId, lines) {
  for (const line of lines) {
    await client.query(
      `INSERT INTO invoice_lines
         (invoice_id, item_id, description, units_on_invoice, qty, unit_price,
          line_total, discount_percent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [invoiceId, line.item_id, line.description, line.units_on_invoice,
       line.qty, line.unit_price, line.line_total, line.discount_percent]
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

// IVA is charged on the pre-discount total (sheet: R = Q * J), and the amount due
// applies the discount to the net (S = J * (1 - L) + R). Both are reproduced
// exactly, including the fact that discounting does not reduce the tax.
const LIST_SQL = `
  SELECT inv.*,
         s.name AS supplier_name,
         COALESCE(agg.lines_total, 0)  AS lines_total,
         COALESCE(agg.line_count, 0)   AS line_count,
         COALESCE(agg.vat_total, 0)    AS vat_total,
         COALESCE(agg.total_to_pay, 0) AS total_to_pay
    FROM invoices inv
    LEFT JOIN suppliers s ON s.id = inv.supplier_id
    LEFT JOIN (
      SELECT l.invoice_id,
             SUM(l.line_total) AS lines_total,
             COUNT(*)          AS line_count,
             SUM(COALESCE(i.vat_rate, 0) * l.line_total) AS vat_total,
             SUM(l.line_total * (1 - COALESCE(l.discount_percent, 0))
                 + COALESCE(i.vat_rate, 0) * l.line_total) AS total_to_pay
        FROM invoice_lines l
        LEFT JOIN inventory i ON i.id = l.item_id
       GROUP BY l.invoice_id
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

    // Every derived column from the sheet, computed rather than stored.
    // variation is agreed minus invoiced, so a NEGATIVE figure means the
    // supplier charged more than the agreed price — the sheet's convention.
    //
    // The benchmark is the pack-derived price, NOT inventory.cost. cost is
    // overwritten from the newest invoice line, so comparing an invoice against
    // it would compare the invoice with itself and always report no variation.
    // pack_price / pack_quantity is the manually maintained figure — the sheet's
    // Price/kg — and invoices never touch it. Mirrors derivePackUnitPrice()
    // in server/lib/pricing.js.
    const { rows: lines } = await pool.query(
      `SELECT l.*,
              i.name          AS item_name,
              i.purchase_unit,
              i.pack_quantity AS weight_per_unit,          -- sheet G
              a.agreed_price,                              -- sheet N
              i.vat_rate,                                  -- sheet Q
              (a.agreed_price - l.unit_price)            AS variation_abs,   -- sheet O
              CASE WHEN a.agreed_price > 0
                   THEN (a.agreed_price - l.unit_price) / a.agreed_price
                   END                                   AS variation_pct,   -- sheet P
              l.line_total * (1 - COALESCE(l.discount_percent, 0))
                                                         AS total_with_discount, -- sheet M
              COALESCE(i.vat_rate, 0) * l.line_total     AS vat_amount,      -- sheet R
              l.line_total * (1 - COALESCE(l.discount_percent, 0))
                + COALESCE(i.vat_rate, 0) * l.line_total AS total_to_pay     -- sheet S
         FROM invoice_lines l
         LEFT JOIN inventory i ON i.id = l.item_id
         LEFT JOIN LATERAL (
           SELECT CASE
                    WHEN i.pack_quantity > 0 AND i.pack_price IS NOT NULL
                    THEN i.pack_price / i.pack_quantity
                    -- No pack pricing recorded: fall back to cost, which an
                    -- invoice will have overwritten, so the variation reads zero.
                    ELSE i.cost
                  END AS agreed_price
         ) a ON TRUE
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
    await insertLines(client, invoice.id, await resolveLines(client, lines));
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
    await insertLines(client, req.params.id, await resolveLines(client, lines));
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
