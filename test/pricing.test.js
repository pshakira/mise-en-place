// Tests for the pricing rules taken from the "Ingredients cost" sheet.
// Values below are real rows from that sheet, so a regression here means the app
// stopped agreeing with the spreadsheet it was modelled on.
const test = require('node:test');
const assert = require('node:assert/strict');

const { derivePackUnitPrice, normalizeVatRate, normalizeUnit } = require('../server/lib/pricing');

const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: got ${actual}, expected ${expected}`);

test('price per unit matches the sheet\'s =(1/B)*D for real rows', () => {
  near(derivePackUnitPrice(0.125, 0.83), 6.64, 'MOZZARELLA');
  near(derivePackUnitPrice(1, 9.1), 9.1, 'GRATTUGGIATO MIX');
  near(derivePackUnitPrice(0.5, 3.82), 7.64, 'MASCARPONE');
  near(derivePackUnitPrice(10, 16.765), 1.6765, 'POLPA DI POMODORO');
  near(derivePackUnitPrice(1.5, 5.72), 3.813333333, 'RICOTTA');
  near(derivePackUnitPrice(2, 12.75), 6.375, 'MOZZARELLA RALADA');
});

test('numeric strings are accepted, because pg returns NUMERIC as text', () => {
  near(derivePackUnitPrice('0.125', '0.83'), 6.64, 'string input');
});

test('an incomplete pack yields null, so a typed price per unit is not clobbered', () => {
  // 12 of the sheet's 86 rows have no Quantity and no Price, and carry a
  // hand-entered price per unit instead.
  assert.equal(derivePackUnitPrice(null, null), null);
  assert.equal(derivePackUnitPrice(null, 4.76), null);
  assert.equal(derivePackUnitPrice(2, null), null);
  assert.equal(derivePackUnitPrice('', ''), null);
});

test('a non-positive pack quantity yields null rather than Infinity', () => {
  assert.equal(derivePackUnitPrice(0, 5), null);
  assert.equal(derivePackUnitPrice(-2, 5), null);
});

test('a free item is priced at zero, not treated as missing', () => {
  assert.equal(derivePackUnitPrice(5, 0), 0);
});

test('IVA normalises to a fraction whichever way it was typed', () => {
  // The sheet contains both conventions for the same two rates.
  near(normalizeVatRate(0.06), 0.06, 'fraction 6%');
  near(normalizeVatRate(6), 0.06, 'percent 6%');
  near(normalizeVatRate(0.23), 0.23, 'fraction 23%');
  near(normalizeVatRate(23), 0.23, 'percent 23%');
  assert.equal(normalizeVatRate(0), 0, 'zero-rated stays zero');
});

test('missing or uninterpretable IVA becomes null', () => {
  assert.equal(normalizeVatRate(null), null);
  assert.equal(normalizeVatRate(''), null);
  assert.equal(normalizeVatRate(undefined), null);
  assert.equal(normalizeVatRate(-5), null, 'negative rate');
  assert.equal(normalizeVatRate(250), null, 'still above 1 after conversion');
});

test('units are trimmed, since the sheet contains " kg"', () => {
  assert.equal(normalizeUnit(' kg', 'kg'), 'kg');
  assert.equal(normalizeUnit('lt ', 'kg'), 'lt');
  assert.equal(normalizeUnit('', 'kg'), 'kg', 'empty falls back');
  assert.equal(normalizeUnit(null, 'g'), 'g', 'null falls back');
});
