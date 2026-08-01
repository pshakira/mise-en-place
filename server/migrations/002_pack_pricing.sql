-- 002_pack_pricing.sql — align inventory with the "Ingredients cost" sheet.
--
-- That sheet's columns split cleanly into user input and one derived column:
--
--   A Product      input   -> inventory.name
--   B Quantity     input   -> pack_quantity   (pack size, e.g. 0.125)
--   C Unit (lt/kg) input   -> purchase_unit
--   D Price        input   -> pack_price      (what one pack costs)
--   E Price/kg     FORMULA -> inventory.cost  = (1/B)*D
--   F Supplier     input   -> supplier_id
--   G IVA          input   -> vat_rate
--   H Last Updated derived -> inventory.updated_at
--
-- All three new columns are nullable on purpose: 12 of the sheet's 86 rows have
-- no Quantity or Price and carry a hand-entered Price/kg instead, and 10 have no
-- IVA at all. Requiring them would reject data the business actually keeps.

ALTER TABLE inventory
  -- Pack size in purchase units. Positive when present; NULL means "no pack
  -- information, cost was entered directly per unit".
  ADD COLUMN pack_quantity NUMERIC
    CHECK (pack_quantity IS NULL OR pack_quantity > 0),

  -- What one pack costs, net of tax — the sheet's Price column.
  ADD COLUMN pack_price NUMERIC
    CHECK (pack_price IS NULL OR pack_price >= 0),

  -- IVA/VAT stored as a fraction (0.06, not 6). The sheet mixes both
  -- conventions; the API normalises before it reaches this constraint.
  --
  -- Recorded but NOT used in costing: the recipe sheets look up Price/kg
  -- directly and never multiply by IVA, so recipe cost is net of tax.
  ADD COLUMN vat_rate NUMERIC
    CHECK (vat_rate IS NULL OR (vat_rate >= 0 AND vat_rate <= 1));

COMMENT ON COLUMN inventory.pack_quantity IS
  'Pack size in purchase units (sheet column B). NULL when cost was entered directly per unit.';
COMMENT ON COLUMN inventory.pack_price IS
  'Cost of one pack, net of tax (sheet column D).';
COMMENT ON COLUMN inventory.vat_rate IS
  'IVA as a fraction, e.g. 0.06. Recorded only — not applied to recipe costing.';
COMMENT ON COLUMN inventory.cost IS
  'Price per purchase unit. Derived as pack_price/pack_quantity when both are set (sheet column E), otherwise entered directly. Overwritten by the latest invoice line when one exists.';
