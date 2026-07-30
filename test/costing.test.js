// Unit tests for the costing engine. No database and no server required:
//   npm test
//
// Fixtures pass numerics as strings on purpose — that is what `pg` returns for
// NUMERIC columns, and it is the shape the engine has to survive.
const test = require('node:test');
const assert = require('node:assert/strict');

const { costPerRecipeUnit, computeAll } = require('../server/lib/costing');

const TOL = 1e-9;
const near = (actual, expected, label) =>
  assert.ok(
    Math.abs(actual - expected) < TOL,
    `${label}: got ${actual}, expected ${expected}`
  );

const ITEMS = [
  { id: 1, name: 'Onion', cost: '5.00', units_per_purchase: '1000', yield_percent: '80',
    recipe_unit: 'g', cal: '40', protein: '1', carbs: '9', fat: '0', fiber: '2', sodium: '4',
    allergens: [], traces: [] },
  { id: 2, name: 'Cream', cost: '3.00', units_per_purchase: '1000', yield_percent: '100',
    recipe_unit: 'mL', cal: '340', protein: '2', carbs: '3', fat: '36', fiber: '0', sodium: '30',
    allergens: ['Milk'], traces: ['Nuts'] },
];

const ONION_PER_G = 5 / 1000 / 0.8;   // 0.00625
const CREAM_PER_ML = 3 / 1000;        // 0.003

test('cost per recipe unit applies the purchase conversion and yield', () => {
  near(costPerRecipeUnit(ITEMS[0]), ONION_PER_G, 'onion');
  near(costPerRecipeUnit(ITEMS[1]), CREAM_PER_ML, 'cream');
});

test('degenerate conversions and yields return 0 rather than Infinity or NaN', () => {
  for (const item of [
    { cost: '5', units_per_purchase: '0', yield_percent: '100' },
    { cost: '5', units_per_purchase: '1000', yield_percent: '0' },
    { cost: 'not a number', units_per_purchase: '1000', yield_percent: '100' },
  ]) {
    const result = costPerRecipeUnit(item);
    assert.ok(Number.isFinite(result) && result === 0, `expected 0, got ${result}`);
  }
});

test('single-level recipe totals and per-serving figures', () => {
  const sauce = { id: 10, name: 'Sauce', servings: 4, price: null, ingredients: [
    { item_id: 1, qty: '500' }, { item_id: 2, qty: '200' },
  ]};
  const { computed } = computeAll([sauce], ITEMS)[0];

  const expected = 500 * ONION_PER_G + 200 * CREAM_PER_ML;
  near(computed.total.cost, expected, 'total cost');
  near(computed.per_serving.cost, expected / 4, 'cost per serving');
  near(computed.total.cal, 40 * 5 + 340 * 2, 'total calories');
  assert.deepEqual(computed.allergens, ['Milk']);
  assert.deepEqual(computed.traces, ['Nuts']);
  assert.equal(computed.margin_percent, null, 'no price means no margin');
});

test('sub-recipe quantities are servings, and cost and allergens roll up', () => {
  const sauce = { id: 10, name: 'Sauce', servings: 4, price: null, ingredients: [
    { item_id: 1, qty: '500' }, { item_id: 2, qty: '200' },
  ]};
  const dish = { id: 11, name: 'Dish', servings: 2, price: '12.00', ingredients: [
    { component_recipe_id: 10, qty: '2' }, { item_id: 1, qty: '100' },
  ]};
  const out = computeAll([sauce, dish], ITEMS);
  const d = out.find(r => r.id === 11).computed;

  const sauceCost = 500 * ONION_PER_G + 200 * CREAM_PER_ML;
  const dishCost = 2 * (sauceCost / 4) + 100 * ONION_PER_G;

  near(d.total.cost, dishCost, 'dish total');
  near(d.margin_percent, (12 - dishCost / 2) / 12 * 100, 'margin');
  assert.deepEqual(d.allergens, ['Milk'], 'allergens cross the sub-recipe boundary');
  assert.deepEqual(d.traces, ['Nuts'], 'traces cross the sub-recipe boundary');
});

test('per-ingredient breakdown sums to the total', () => {
  const sauce = { id: 10, name: 'Sauce', servings: 4, price: null,
    ingredients: [{ item_id: 1, qty: '500' }, { item_id: 2, qty: '200' }] };
  const dish = { id: 11, name: 'Dish', servings: 2, price: '12.00',
    ingredients: [{ component_recipe_id: 10, qty: '2' }, { item_id: 1, qty: '100' }] };
  const d = computeAll([sauce, dish], ITEMS).find(r => r.id === 11).computed;

  assert.equal(d.lines.length, 2);
  assert.equal(d.lines[0].kind, 'recipe');
  assert.equal(d.lines[0].label, 'Sauce');
  assert.equal(d.lines[0].unit, 'servings');
  assert.equal(d.lines[1].kind, 'item');
  near(d.lines.reduce((s, l) => s + l.cost, 0), d.total.cost, 'lines sum to total');
});

test('nesting three deep resolves', () => {
  const stock = { id: 20, name: 'Stock', servings: 10, price: null,
    ingredients: [{ item_id: 1, qty: '1000' }] };
  const soup  = { id: 21, name: 'Soup', servings: 5, price: null,
    ingredients: [{ component_recipe_id: 20, qty: '5' }] };
  const plate = { id: 22, name: 'Plate', servings: 1, price: null,
    ingredients: [{ component_recipe_id: 21, qty: '1' }] };

  const out = computeAll([stock, soup, plate], ITEMS);
  const stockCost = 1000 * ONION_PER_G;
  near(out.find(r => r.id === 22).computed.total.cost, stockCost / 10, 'plate cost');
});

test('a cycle is reported per-recipe and does not affect siblings', () => {
  const a = { id: 30, name: 'A', servings: 1, price: null,
    ingredients: [{ component_recipe_id: 31, qty: '1' }] };
  const b = { id: 31, name: 'B', servings: 1, price: null,
    ingredients: [{ component_recipe_id: 30, qty: '1' }] };
  const fine = { id: 32, name: 'Fine', servings: 1, price: null,
    ingredients: [{ item_id: 1, qty: '100' }] };

  const out = computeAll([a, b, fine], ITEMS);   // must not throw
  const cyclic = out.find(r => r.id === 30);
  assert.equal(cyclic.computed, null);
  assert.match(cyclic.cycle_error, /cycle detected/i);
  near(out.find(r => r.id === 32).computed.total.cost, 100 * ONION_PER_G, 'sibling');
});

test('unknown ingredient references are skipped, not fatal', () => {
  const orphan = { id: 40, name: 'Orphan', servings: 1, price: null, ingredients: [
    { item_id: 999, qty: '100' }, { item_id: 1, qty: '100' },
  ]};
  near(computeAll([orphan], ITEMS)[0].computed.total.cost, 100 * ONION_PER_G, 'orphan');
});

test('non-positive quantities are ignored', () => {
  const junk = { id: 50, name: 'Junk', servings: 1, price: null, ingredients: [
    { item_id: 1, qty: '0' }, { item_id: 1, qty: '-5' }, { item_id: 1, qty: '10' },
  ]};
  near(computeAll([junk], ITEMS)[0].computed.total.cost, 10 * ONION_PER_G, 'junk');
});

test('zero servings does not divide by zero', () => {
  const zero = { id: 60, name: 'Zero', servings: 0, price: null,
    ingredients: [{ item_id: 1, qty: '100' }] };
  const c = computeAll([zero], ITEMS)[0].computed;
  assert.ok(Number.isFinite(c.per_serving.cost), 'per-serving cost must be finite');
});
