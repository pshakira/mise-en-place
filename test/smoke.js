// End-to-end smoke test. Exercises the real API over HTTP: unit conversion,
// yield, latest-price propagation, the stock ledger, sub-recipe rollup, cycle
// rejection, delete guards, and cache reprojection on invoice edit and delete.
//
//   npm run smoke
//
// Expects a server on :3000 and an EMPTY database — it asserts on absolute
// counts, so run it against a fresh schema:
//
//   dropdb mise && createdb mise && npm run migrate
//
// It writes test data and does not clean up after itself.
const BASE = (process.env.SMOKE_BASE_URL || 'http://localhost:3000') + '/api';

let pass = 0, fail = 0;
const failures = [];

function ok(label, cond, detail) {
  if (cond) { pass++; console.log(`  ok   ${label}`); }
  else { fail++; failures.push(label); console.log(`  FAIL ${label}${detail ? ' :: ' + JSON.stringify(detail) : ''}`); }
}
function near(label, actual, expected, tol = 0.001) {
  ok(`${label} (${actual} ≈ ${expected})`, Math.abs(parseFloat(actual) - expected) < tol);
}

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, json };
}

(async () => {
  console.log('\n== suppliers ==');
  const sup = await call('POST', '/suppliers', { name: 'Hortas do Oeste', category: 'Produce', terms: 'Net 30' });
  ok('create supplier -> 201', sup.status === 201, sup.json);
  const supplierId = sup.json.id;

  const dup = await call('POST', '/suppliers', { name: 'hortas do oeste' });
  ok('duplicate name (different case) -> 409', dup.status === 409, dup.json);

  const sup2 = await call('POST', '/suppliers', { name: 'Peixaria Atlântico', category: 'Meat & Seafood' });
  const supplier2Id = sup2.json.id;

  console.log('\n== inventory ==');
  const onion = await call('POST', '/inventory', {
    name: 'Onion', category: 'Vegetables', purchase_unit: 'kg', recipe_unit: 'g',
    units_per_purchase: 1000, yield_percent: 80, min_stock: 2000, cost: 0,
    supplier_id: supplierId, cal: 40, protein: 1, carbs: 9, fat: 0, fiber: 2, sodium: 4,
    allergens: [], traces: [],
  });
  ok('create item -> 201', onion.status === 201, onion.json);
  const onionId = onion.json.id;
  near('cost/recipe unit with 0 cost', onion.json.cost_per_recipe_unit, 0);

  const cream = await call('POST', '/inventory', {
    name: 'Cream', purchase_unit: 'L', recipe_unit: 'mL', units_per_purchase: 1000,
    yield_percent: 100, cost: 3, cal: 340, protein: 2, carbs: 3, fat: 36,
    allergens: ['Milk'], traces: ['Nuts'],
  });
  const creamId = cream.json.id;
  near('cream cost/mL', cream.json.cost_per_recipe_unit, 0.003);

  console.log('\n== invoice 1: sets latest cost and records a delivery ==');
  const inv1 = await call('POST', '/invoices', {
    num: 'FT-001', supplier_id: supplierId, date: '2026-07-01', due: '2026-07-31',
    amount: 20, category: 'Produce', status: 'Pending',
    lines: [{ item_id: onionId, description: 'Cebola nacional', qty: 5, unit_price: 4.0 }],
  });
  ok('create invoice with line -> 201', inv1.status === 201, inv1.json);

  let inv = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  near('item cost set from invoice line', inv.cost, 4.0);
  near('stock = 5 kg converted to 5000 g', inv.stock, 5000);
  near('cost/recipe unit includes 80% yield', inv.cost_per_recipe_unit, 4 / 1000 / 0.8);

  console.log('\n== invoice 2: price rise ==');
  const inv2 = await call('POST', '/invoices', {
    num: 'FT-002', supplier_id: supplierId, date: '2026-07-15',
    amount: 25, category: 'Produce', status: 'Pending',
    lines: [{ item_id: onionId, description: 'Cebola nacional', qty: 5, unit_price: 5.0 }],
  });
  ok('create second invoice -> 201', inv2.status === 201, inv2.json);

  inv = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  near('cost now reflects the newer invoice', inv.cost, 5.0);
  near('stock accumulated across both deliveries', inv.stock, 10000);

  console.log('\n== price change detection ==');
  const changes = (await call('GET', '/prices/changes?threshold=0')).json;
  ok('one change detected', changes.length === 1, changes);
  if (changes.length) {
    const c = changes[0];
    ok('change is for the right item', c.item_name === 'Onion', c.item_name);
    ok('attributed to the right supplier', c.supplier_name === 'Hortas do Oeste', c.supplier_name);
    near('previous price', c.previous_price, 4.0);
    near('current price', c.current_price, 5.0);
    near('delta %', c.delta_percent, 25);
  }
  const high = (await call('GET', '/prices/changes?threshold=30')).json;
  ok('threshold filters it out at 30%', high.length === 0, high);

  console.log('\n== a second supplier is not a price change ==');
  await call('POST', '/invoices', {
    num: 'FT-A1', supplier_id: supplier2Id, date: '2026-07-16', amount: 60,
    lines: [{ item_id: onionId, qty: 5, unit_price: 12.0 }],
  });
  const stillOne = (await call('GET', '/prices/changes?threshold=0')).json;
  ok('different supplier does not create a change', stillOne.length === 1, stillOne.map(c => c.supplier_name));

  console.log('\n== reconciliation flag ==');
  const bad = await call('POST', '/invoices', {
    num: 'FT-003', supplier_id: supplierId, date: '2026-07-20', amount: 100,
    lines: [{ item_id: creamId, qty: 2, unit_price: 3.0 }],
  });
  const badRow = (await call('GET', '/invoices')).json.find(i => i.id === bad.json.id);
  ok('mismatched header total flagged', badRow.reconciled === false, badRow);
  near('lines total computed', badRow.lines_total, 6);

  console.log('\n== recipes with a sub-recipe ==');
  // Derive the expectation from live state rather than assuming a price: by now
  // three invoices have touched this item and the latest one sets its cost.
  const liveOnion = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  const onionPerG = parseFloat(liveOnion.cost) / 1000 / 0.8;
  near('cost/recipe unit matches the latest invoice across all suppliers',
       liveOnion.cost_per_recipe_unit, onionPerG);

  const sauce = await call('POST', '/recipes', {
    name: 'Tomato Sauce', category: 'Sauce', servings: 4, time_minutes: 40,
    ingredients: [{ item_id: onionId, qty: 500 }, { item_id: creamId, qty: 200 }],
  });
  ok('create sub-recipe -> 201', sauce.status === 201, sauce.json);
  const sauceId = sauce.json.id;
  const sauceCost = 500 * onionPerG + 200 * 0.003;
  near('sauce total cost', sauce.json.computed.total.cost, sauceCost);
  ok('sauce carries Milk allergen', sauce.json.computed.allergens.join(',') === 'Milk', sauce.json.computed.allergens);

  const dish = await call('POST', '/recipes', {
    name: 'Onion Gratin', category: 'Main', servings: 2, price: 12,
    ingredients: [{ component_recipe_id: sauceId, qty: 2 }, { item_id: onionId, qty: 100 }],
  });
  ok('create parent recipe -> 201', dish.status === 201, dish.json);
  const dishId = dish.json.id;
  const dishCost = 2 * (sauceCost / 4) + 100 * onionPerG;
  near('dish cost rolls up through sub-recipe', dish.json.computed.total.cost, dishCost);
  near('dish margin %', dish.json.computed.margin_percent, (12 - dishCost / 2) / 12 * 100);
  ok('allergens propagate through sub-recipe', dish.json.computed.allergens.join(',') === 'Milk', dish.json.computed.allergens);
  ok('traces propagate through sub-recipe', dish.json.computed.traces.join(',') === 'Nuts', dish.json.computed.traces);
  ok('per-ingredient breakdown returned', dish.json.computed.lines.length === 2, dish.json.computed.lines);

  console.log('\n== cycle rejection ==');
  const cycle = await call('PUT', `/recipes/${sauceId}`, {
    name: 'Tomato Sauce', servings: 4,
    ingredients: [{ component_recipe_id: dishId, qty: 1 }],
  });
  ok('indirect cycle rejected -> 400', cycle.status === 400, cycle);
  const selfRef = await call('PUT', `/recipes/${sauceId}`, {
    name: 'Tomato Sauce', servings: 4,
    ingredients: [{ component_recipe_id: sauceId, qty: 1 }],
  });
  ok('self-reference rejected', selfRef.status >= 400, selfRef);

  const stillFine = (await call('GET', '/recipes')).json.find(r => r.id === sauceId);
  ok('sauce survived the rejected edits', stillFine.ingredients.length === 2, stillFine.ingredients.length);

  console.log('\n== stock ledger ==');
  const waste = await call('POST', '/stock/movements', { item_id: onionId, kind: 'waste', qty: 500, note: 'trim' });
  ok('waste recorded -> 201', waste.status === 201, waste.json);
  near('waste reduced stock even though qty was positive', waste.json.stock, 10000 + 5000 - 500);

  const count = await call('POST', '/stock/movements', { item_id: onionId, kind: 'stocktake', counted: 9000 });
  near('stocktake sets the absolute level', count.json.stock, 9000);
  near('stocktake stored the correction it applied', count.json.movement.qty, 9000 - 14500);

  const noQty = await call('POST', '/stock/movements', { item_id: onionId, kind: 'prep', qty: 0 });
  ok('zero qty rejected -> 400', noQty.status === 400, noQty.json);
  const badKind = await call('POST', '/stock/movements', { item_id: onionId, kind: 'teleport', qty: 5 });
  ok('unknown kind rejected -> 400', badKind.status === 400, badKind.json);

  console.log('\n== delete guards ==');
  const delSup = await call('DELETE', `/suppliers/${supplierId}`);
  ok('supplier with invoices -> 409', delSup.status === 409, delSup.json);
  const delItem = await call('DELETE', `/inventory/${onionId}`);
  ok('item used by invoices/recipes -> 409', delItem.status === 409, delItem.json);
  const delSauce = await call('DELETE', `/recipes/${sauceId}`);
  ok('recipe used as sub-recipe -> 409', delSauce.status === 409, delSauce.json);

  console.log('\n== invoice edit reprojects caches ==');
  // Dated after every other onion line so this edit becomes the latest price.
  const beforeEdit = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  const edit = await call('PUT', `/invoices/${inv2.json.id}`, {
    num: 'FT-002', supplier_id: supplierId, date: '2026-07-25', amount: 36,
    lines: [{ item_id: onionId, qty: 6, unit_price: 6.0 }],
  });
  ok('edit invoice -> 200', edit.status === 200, edit.json);
  inv = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  near('corrected price propagated to item cost', inv.cost, 6.0);
  // The edit changed qty from 5 kg to 6 kg, so the delivery movement is replaced,
  // not duplicated: stock should move by exactly +1000 g.
  near('delivery movement replaced rather than duplicated',
       parseFloat(inv.stock) - parseFloat(beforeEdit.stock), 1000);

  console.log('\n== deleting an invoice reverts the price ==');
  const del = await call('DELETE', `/invoices/${inv2.json.id}`);
  ok('delete invoice -> 200', del.status === 200, del.json);
  inv = (await call('GET', '/inventory')).json.find(i => i.id === onionId);
  near('cost fell back to the next most recent line', inv.cost, 12.0);

  console.log('\n== invoice lines reproduce the Invoice Records sheet ==');
  // Three real rows from that sheet, with its own computed values as the
  // expectations. Columns are named as they appear there.
  const makro = await call('POST', '/suppliers', { name: 'MAKRO', category: 'Dry Goods' });
  // The agreed price is the Ingredients cost sheet's Price/kg, i.e. the pack
  // price divided by the pack size. Stored that way so an invoice cannot
  // overwrite the benchmark it is being measured against.
  const sheetItems = [
    // name,        pack size (G), pack price, agreed €/kg (N = price/pack), IVA (Q)
    ['MANTEIGA',    1, 7.19, 7.19, 0.06],
    ['LEITE (1L)',  1, 0.74, 0.74, 0.06],
    ['NATAS',       2, 5.80, 2.90, 0.06],
  ];
  const sheetIds = {};
  for (const [name, pack, packPrice, agreed, vat] of sheetItems) {
    const res = await call('POST', '/inventory', {
      name, purchase_unit: 'kg', recipe_unit: 'g', units_per_purchase: 1000,
      pack_quantity: pack, pack_price: packPrice, vat_rate: vat,
    });
    sheetIds[name] = res.json.id;
    near(`${name}: agreed price derived from the pack`, res.json.cost, agreed);
  }

  const sheetInvoice = await call('POST', '/invoices', {
    num: '14570', supplier_id: makro.json.id, date: '2024-03-01', amount: 150.24,
    lines: [
      // Item, Quantity of unit (H), Total Price without IVA (J)
      { item_id: sheetIds['MANTEIGA'],   units_on_invoice: 6,  line_total: 45.72 },
      { item_id: sheetIds['LEITE (1L)'], units_on_invoice: 12, line_total: 8.90 },
      { item_id: sheetIds['NATAS'],      units_on_invoice: 14, line_total: 95.62 },
    ],
  });
  ok('create sheet-shaped invoice -> 201', sheetInvoice.status === 201, sheetInvoice.json);

  const detail = (await call('GET', `/invoices/${sheetInvoice.json.id}`)).json;
  const byName = n => detail.lines.find(l => l.item_name === n);

  const manteiga = byName('MANTEIGA');
  near('MANTEIGA weight per unit (G)', manteiga.weight_per_unit, 1);
  near('MANTEIGA total weight (I = G*H)', manteiga.qty, 6);
  near('MANTEIGA price per kg (K = J/I)', manteiga.unit_price, 7.62);
  near('MANTEIGA agreed price (N)', manteiga.agreed_price, 7.19);
  near('MANTEIGA variation € (O = N-K)', manteiga.variation_abs, -0.43);
  near('MANTEIGA variation % (P = O/N)', manteiga.variation_pct, -0.05980528512, 1e-8);
  near('MANTEIGA IVA € (R = Q*J)', manteiga.vat_amount, 2.7432);
  near('MANTEIGA total to pay (S = J+R)', manteiga.total_to_pay, 48.4632);

  const leite = byName('LEITE (1L)');
  near('LEITE total weight (I)', leite.qty, 12);
  near('LEITE price per kg (K)', leite.unit_price, 0.7416666667, 1e-8);
  near('LEITE variation € (O)', leite.variation_abs, -0.001666666667, 1e-8);

  const natas = byName('NATAS');
  near('NATAS total weight (I = 2 x 14)', natas.qty, 28);
  near('NATAS price per kg (K)', natas.unit_price, 3.415);
  near('NATAS variation € (O)', natas.variation_abs, -0.515);
  near('NATAS variation % (P)', natas.variation_pct, -0.1775862069, 1e-8);
  near('NATAS IVA € (R)', natas.vat_amount, 5.7372);
  near('NATAS total to pay (S)', natas.total_to_pay, 101.3572);

  // Negative variation means charged above the agreed price — the sheet's sign.
  ok('all three lines flagged as above agreed price',
     [manteiga, leite, natas].every(l => parseFloat(l.variation_abs) < 0));

  const invoiceRow = (await call('GET', '/invoices')).json.find(i => i.id === sheetInvoice.json.id);
  near('invoice net total', invoiceRow.lines_total, 45.72 + 8.90 + 95.62);
  near('invoice IVA total', invoiceRow.vat_total, (45.72 + 8.90 + 95.62) * 0.06);
  near('invoice total to pay', invoiceRow.total_to_pay, (45.72 + 8.90 + 95.62) * 1.06);

  console.log('\n== discount (sheet L, M and the S variant that uses it) ==');
  const discounted = await call('PUT', `/invoices/${sheetInvoice.json.id}`, {
    num: '14570', supplier_id: makro.json.id, date: '2024-03-01', amount: 45.72,
    lines: [{ item_id: sheetIds['MANTEIGA'], units_on_invoice: 6, line_total: 45.72, discount_percent: 0.1 }],
  });
  ok('update with a discount -> 200', discounted.status === 200, discounted.json);
  const withDiscount = (await call('GET', `/invoices/${sheetInvoice.json.id}`)).json.lines[0];
  near('total with discount (M = J*(1-L))', withDiscount.total_with_discount, 41.148);
  // The sheet charges IVA on the pre-discount total, so R is unchanged by L.
  near('IVA still on the pre-discount total (R = Q*J)', withDiscount.vat_amount, 2.7432);
  near('total to pay (S = J*(1-L)+R)', withDiscount.total_to_pay, 43.8912);

  console.log('\n== extraction reports it is unconfigured ==');
  const ex = await call('POST', '/invoices/extract', { image_base64: 'AAAA', media_type: 'image/png' });
  ok('extract without API key -> 501', ex.status === 501, ex.json);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail) { console.log('failures:'); failures.forEach(f => console.log('  - ' + f)); process.exitCode = 1; }
})();
