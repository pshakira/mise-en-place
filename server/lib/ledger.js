// Projections derived from the movement ledger and invoice lines.
//
// inventory.stock and inventory.cost are both caches. These functions recompute
// them from their sources rather than adjusting them in place, so editing or
// deleting an invoice cannot leave a stale number behind.

// stock = SUM of every movement for the item.
async function syncStockLevels(client, itemIds) {
  if (!itemIds.length) return;
  await client.query(
    `UPDATE inventory i
        SET stock = COALESCE(
              (SELECT SUM(m.qty) FROM stock_movements m WHERE m.item_id = i.id), 0),
            updated_at = NOW()
      WHERE i.id = ANY($1::int[])`,
    [itemIds]
  );
}

// cost = unit price on the most recent invoice line for the item (PRD §6:
// latest purchase price). Recomputed rather than overwritten so that correcting
// a mis-keyed invoice restores the previous price instead of stranding the typo.
async function refreshLatestCosts(client, itemIds) {
  if (!itemIds.length) return;
  await client.query(
    `UPDATE inventory i
        SET cost = latest.unit_price,
            updated_at = NOW()
       FROM (
         SELECT l.item_id,
                l.unit_price,
                ROW_NUMBER() OVER (
                  PARTITION BY l.item_id
                  ORDER BY COALESCE(inv.date, inv.created_at::date) DESC, l.id DESC
                ) AS rn
           FROM invoice_lines l
           JOIN invoices inv ON inv.id = l.invoice_id
          WHERE l.item_id = ANY($1::int[])
       ) latest
      WHERE latest.item_id = i.id AND latest.rn = 1`,
    [itemIds]
  );
}

// Turns the stock-bearing lines of an invoice into delivery movements. Quantities
// on an invoice are in purchase units; the ledger is in recipe units.
// Movements cascade from invoice_lines, so replacing an invoice's lines replaces
// its movements — call this after the lines are written.
async function recordInvoiceDeliveries(client, invoiceId) {
  await client.query(
    `INSERT INTO stock_movements (item_id, kind, qty, invoice_line_id, occurred_at, note)
     SELECT l.item_id,
            'delivery',
            l.qty * i.units_per_purchase,
            l.id,
            COALESCE(inv.date, CURRENT_DATE),
            CASE WHEN COALESCE(inv.num, '') = '' THEN 'Delivery'
                 ELSE 'Invoice ' || inv.num END
       FROM invoice_lines l
       JOIN inventory i ON i.id = l.item_id
       JOIN invoices inv ON inv.id = l.invoice_id
      WHERE l.invoice_id = $1 AND l.item_id IS NOT NULL`,
    [invoiceId]
  );
}

// Every item touched by an invoice, before and after an edit, so both the items
// being added and the ones being removed get their caches recomputed.
async function itemIdsForInvoice(client, invoiceId) {
  const { rows } = await client.query(
    'SELECT DISTINCT item_id FROM invoice_lines WHERE invoice_id = $1 AND item_id IS NOT NULL',
    [invoiceId]
  );
  return rows.map(r => r.item_id);
}

module.exports = {
  syncStockLevels,
  refreshLatestCosts,
  recordInvoiceDeliveries,
  itemIdsForInvoice,
};
