-- 003_invoice_line_detail.sql — align invoice lines with the "Invoice Records" sheet.
--
-- That sheet records one row per invoice line, and its columns split into what a
-- person types and what the spreadsheet works out:
--
--   B Date                     input   -> invoices.date
--   C Paid                     input   -> invoices.status  (used in 3 of 2393 rows)
--   D Distributor              input   -> invoices.supplier_id
--   E Invoice Nº               input   -> invoices.num
--   F Item                     input   -> invoice_lines.item_id
--   G Weight per unit (Kg)     FORMULA -> inventory.pack_quantity, via lookup
--   H Quantity of unit         input   -> units_on_invoice          (new)
--   I Total Weight (Kg)        FORMULA -> invoice_lines.qty  = G * H
--   J Total Price without IVA  input   -> invoice_lines.line_total   (now an input)
--   K Price per Kg from Invoice FORMULA-> invoice_lines.unit_price = J / I
--   L Discount (%)             input   -> discount_percent           (new)
--   M Total Price with Discount FORMULA-> computed on read: J * (1 - L)
--   N Agreed Price per Kg      FORMULA -> inventory.cost, via lookup
--   O Variation (€)            FORMULA -> computed on read: N - K
--   P Variation (%)            FORMULA -> computed on read: O / N
--   Q IVA (%)                  FORMULA -> inventory.vat_rate, via lookup
--   R IVA (€)                  FORMULA -> computed on read: Q * J
--   S Total to Pay             FORMULA -> computed on read: J * (1 - L) + R
--
-- The A "Month" column is =MONTH(B) and needs no storage.
--
-- Columns M, O, P, R and S are derived on read rather than stored: each is a
-- pure function of the line and its item, and storing them would create a second
-- copy to keep in step with the item's price and IVA.

ALTER TABLE invoice_lines
  -- The sheet's H: how many packs appear on the invoice, not a weight.
  -- Nullable, because a line can still be entered directly in purchase units.
  ADD COLUMN units_on_invoice NUMERIC
    CHECK (units_on_invoice IS NULL OR units_on_invoice > 0),

  -- The sheet's L, a fraction (0.1 = 10%). Present in only 2 of 2393 rows, so
  -- nullable and treated as zero when absent.
  ADD COLUMN discount_percent NUMERIC
    CHECK (discount_percent IS NULL OR (discount_percent >= 0 AND discount_percent <= 1));

-- line_total becomes an input rather than a generated column.
--
-- Why it cannot stay generated: the sheet types the line total (J) and divides to
-- get the price per unit (K). Recomputing J as qty * unit_price will not always
-- return the number that was typed — €8.90 over 12 units is €0.741666… per unit,
-- and multiplying back does not land on 8.90 exactly. An invoice total has to
-- reconcile to the cent, so the typed figure is the one that is stored.
ALTER TABLE invoice_lines ADD COLUMN line_total_input NUMERIC;
UPDATE invoice_lines SET line_total_input = line_total;
ALTER TABLE invoice_lines DROP COLUMN line_total;
ALTER TABLE invoice_lines RENAME COLUMN line_total_input TO line_total;
ALTER TABLE invoice_lines
  ALTER COLUMN line_total SET NOT NULL,
  ADD CONSTRAINT invoice_lines_line_total_non_negative CHECK (line_total >= 0);

COMMENT ON COLUMN invoice_lines.units_on_invoice IS
  'Sheet column H: number of packs on the invoice. qty is this times the item pack size.';
COMMENT ON COLUMN invoice_lines.qty IS
  'Sheet column I: total quantity in purchase units. Derived from units_on_invoice when that is given.';
COMMENT ON COLUMN invoice_lines.line_total IS
  'Sheet column J: total price for the line, net of IVA. Entered, not computed.';
COMMENT ON COLUMN invoice_lines.unit_price IS
  'Sheet column K: line_total / qty. Compared against the item''s agreed price to give the variation.';
COMMENT ON COLUMN invoice_lines.discount_percent IS
  'Sheet column L, as a fraction. IVA is charged on the pre-discount total, matching the sheet.';
