// Pricing rules taken from the "Ingredients cost" sheet of the Pricing Index
// workbook. Kept in one place, and separate from the routes, so the two rules
// that have real edge cases can be tested directly.

const { num } = require('./costing');

// The sheet's column E: Price/kg = (1/Quantity) * Price.
//
// Returns null when the pack is not fully described. That is not an error
// condition — 12 of the sheet's 86 rows leave Quantity and Price empty and carry
// a hand-typed price per unit instead, so the caller falls back to whatever cost
// was entered directly rather than overwriting it with zero.
function derivePackUnitPrice(packQuantity, packPrice) {
  if (packQuantity == null || packPrice == null || packQuantity === '' || packPrice === '') {
    return null;
  }
  const quantity = num(packQuantity);
  const price = num(packPrice);
  if (quantity <= 0) return null;
  return price / quantity;
}

// IVA is entered inconsistently in the sheet: 63 rows use 0.06 and 8 use 0.23,
// but 4 rows say 23 and one says 6 — the same rate typed as a percentage.
// Stored consistently as a fraction so a rate can never be off by 100x.
//
// The ambiguity is only theoretical: a VAT rate of 100% or more does not exist,
// so any value above 1 is a percentage that was typed without the decimal.
function normalizeVatRate(value) {
  if (value == null || value === '') return null;
  const rate = num(value);
  if (!Number.isFinite(rate) || rate < 0) return null;
  const fraction = rate > 1 ? rate / 100 : rate;
  // Anything still above 1 after conversion (e.g. someone typed 250) is not a
  // rate we can interpret, so it is rejected rather than silently clamped.
  return fraction > 1 ? null : fraction;
}

// Trailing/leading spaces exist in the sheet's Unit column (' kg' appears twice),
// which is enough to break a lookup keyed on the unit.
function normalizeUnit(value, fallback) {
  const text = String(value == null ? '' : value).trim();
  return text === '' ? fallback : text;
}

module.exports = { derivePackUnitPrice, normalizeVatRate, normalizeUnit };
