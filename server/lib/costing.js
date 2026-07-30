// Costing and nutrition rollup.
//
// This runs on the server and nowhere else. The browser used to compute cost and
// nutrition itself (utils.js calcNutrition), which meant two implementations of
// the same domain rules drifting apart. Since the point of this revision is a
// food cost number the owner trusts, there is exactly one implementation.

const NUTRIENTS = ['cal', 'protein', 'carbs', 'fat', 'fiber', 'sodium'];

// pg returns NUMERIC as a string; everything here goes through this.
function num(value) {
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

// What one recipe unit of an item actually costs by the time it reaches the pan.
//
//   cost               is per purchase unit (e.g. €4.50 per 5kg sack)
//   units_per_purchase converts purchase unit -> recipe unit (5000 g)
//   yield_percent      accounts for trim loss: at 80% yield you must buy 1.25 g
//                      for every 1 g that gets cooked
function costPerRecipeUnit(item) {
  const perPurchase = num(item.cost);
  const perUnit = num(item.units_per_purchase);
  const yieldPct = num(item.yield_percent);
  if (perPurchase === 0) return 0;
  if (perUnit <= 0 || yieldPct <= 0) return 0;
  return perPurchase / perUnit / (yieldPct / 100);
}

class CycleError extends Error {
  constructor(pathIds) {
    super(`Recipe cycle detected: ${pathIds.join(' -> ')}`);
    this.name = 'CycleError';
    this.pathIds = pathIds;
  }
}

function blankTotals() {
  const totals = { cost: 0 };
  for (const key of NUTRIENTS) totals[key] = 0;
  return totals;
}

function buildContext(recipes, items) {
  return {
    recipes: new Map(recipes.map(r => [r.id, r])),
    items: new Map(items.map(i => [i.id, i])),
    cache: new Map(),
  };
}

// Rolls one recipe up through however many levels of sub-recipe it has.
// `stack` carries the current path so a cycle can name itself.
function computeRecipe(recipeId, ctx, stack = []) {
  if (ctx.cache.has(recipeId)) return ctx.cache.get(recipeId);
  if (stack.includes(recipeId)) throw new CycleError([...stack, recipeId]);

  const recipe = ctx.recipes.get(recipeId);
  if (!recipe) {
    return {
      total: blankTotals(),
      per_serving: blankTotals(),
      lines: [],
      allergens: [],
      traces: [],
      margin_percent: null,
      missing: true,
    };
  }

  stack.push(recipeId);

  const total = blankTotals();
  const allergens = new Set();
  const traces = new Set();
  // Per-ingredient contributions, so the UI can show a cost breakdown without
  // reimplementing any of this.
  const lines = [];

  for (const ing of recipe.ingredients || []) {
    const qty = num(ing.qty);
    if (qty <= 0) continue;

    if (ing.item_id != null) {
      const item = ctx.items.get(ing.item_id);
      if (!item) continue;

      const contribution = blankTotals();
      contribution.cost = costPerRecipeUnit(item) * qty;

      // Nutrition columns are per 100 recipe units.
      const per100 = qty / 100;
      for (const key of NUTRIENTS) contribution[key] = num(item[key]) * per100;

      total.cost += contribution.cost;
      for (const key of NUTRIENTS) total[key] += contribution[key];

      for (const a of item.allergens || []) allergens.add(a);
      for (const t of item.traces || []) traces.add(t);

      lines.push({
        kind: 'item',
        ref_id: item.id,
        label: item.name,
        qty,
        unit: item.recipe_unit,
        allergens: [...(item.allergens || [])].sort(),
        traces: [...(item.traces || [])].sort(),
        ...contribution,
      });
    } else if (ing.component_recipe_id != null) {
      // qty is servings of the sub-recipe.
      const sub = computeRecipe(ing.component_recipe_id, ctx, stack);
      const component = ctx.recipes.get(ing.component_recipe_id);

      const contribution = blankTotals();
      contribution.cost = sub.per_serving.cost * qty;
      for (const key of NUTRIENTS) contribution[key] = sub.per_serving[key] * qty;

      total.cost += contribution.cost;
      for (const key of NUTRIENTS) total[key] += contribution[key];

      for (const a of sub.allergens) allergens.add(a);
      for (const t of sub.traces) traces.add(t);

      lines.push({
        kind: 'recipe',
        ref_id: ing.component_recipe_id,
        label: component ? component.name : `Recipe #${ing.component_recipe_id}`,
        qty,
        unit: qty === 1 ? 'serving' : 'servings',
        allergens: sub.allergens,
        traces: sub.traces,
        ...contribution,
      });
    }
  }

  stack.pop();

  const servings = num(recipe.servings) > 0 ? num(recipe.servings) : 1;
  const per_serving = { cost: total.cost / servings };
  for (const key of NUTRIENTS) per_serving[key] = total[key] / servings;

  const price = recipe.price == null ? null : num(recipe.price);
  const margin_percent =
    price && price > 0 ? ((price - per_serving.cost) / price) * 100 : null;

  const result = {
    total,
    per_serving,
    lines,
    allergens: [...allergens].sort(),
    traces: [...traces].sort(),
    margin_percent,
  };

  ctx.cache.set(recipeId, result);
  return result;
}

// Decorates every recipe with its rollup. A cycle is reported per-recipe rather
// than failing the whole list, so a bad edit doesn't black out the page.
function computeAll(recipes, items) {
  const ctx = buildContext(recipes, items);
  return recipes.map(recipe => {
    try {
      return { ...recipe, computed: computeRecipe(recipe.id, ctx) };
    } catch (err) {
      if (err instanceof CycleError) {
        return { ...recipe, computed: null, cycle_error: err.message };
      }
      throw err;
    }
  });
}

module.exports = {
  NUTRIENTS,
  num,
  costPerRecipeUnit,
  buildContext,
  computeRecipe,
  computeAll,
  CycleError,
};
