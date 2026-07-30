const express = require('express');
const router = express.Router();
const { pool } = require('../db');
const { sendError, badRequest } = require('../lib/http');
const { computeAll, num } = require('../lib/costing');

// Loads recipes with their ingredients, plus the inventory needed to roll them
// up. The whole graph is loaded because a sub-recipe's cost depends on items that
// may not appear in the recipe being asked for.
async function loadGraph(executor) {
  const [{ rows: recipes }, { rows: ingredients }, { rows: items }] = await Promise.all([
    executor.query('SELECT * FROM recipes ORDER BY name ASC'),
    executor.query(`
      SELECT ri.*,
             i.name  AS item_name,
             i.recipe_unit,
             cr.name AS component_recipe_name,
             cr.servings AS component_recipe_servings
        FROM recipe_ingredients ri
        LEFT JOIN inventory i ON i.id = ri.item_id
        LEFT JOIN recipes cr ON cr.id = ri.component_recipe_id
       ORDER BY ri.id ASC
    `),
    executor.query('SELECT * FROM inventory'),
  ]);

  const byRecipe = new Map();
  for (const ing of ingredients) {
    if (!byRecipe.has(ing.recipe_id)) byRecipe.set(ing.recipe_id, []);
    byRecipe.get(ing.recipe_id).push(ing);
  }

  const withIngredients = recipes.map(r => ({ ...r, ingredients: byRecipe.get(r.id) || [] }));
  return computeAll(withIngredients, items);
}

function readHeader(body) {
  return {
    name: body.name || 'Untitled',
    category: body.category || null,
    servings: Math.max(1, parseInt(body.servings, 10) || 1),
    time_minutes: parseInt(body.time_minutes, 10) || 0,
    price: body.price === '' || body.price == null ? null : num(body.price),
    description: body.description || null,
    instructions: body.instructions || null,
  };
}

// An ingredient targets exactly one of an inventory item or another recipe.
function readIngredients(body) {
  const raw = Array.isArray(body.ingredients) ? body.ingredients : [];
  return raw
    .map(ing => ({
      item_id: ing.item_id || null,
      component_recipe_id: ing.component_recipe_id || null,
      qty: num(ing.qty),
    }))
    .filter(ing => ing.qty > 0 && (ing.item_id || ing.component_recipe_id))
    .map(ing => {
      if (ing.item_id && ing.component_recipe_id) {
        throw badRequest('An ingredient cannot be both an inventory item and a sub-recipe.');
      }
      return ing;
    });
}

// Rejects a save that would make a recipe reachable from itself. The check walks
// the existing graph from the proposed components: if any path arrives back at
// this recipe, adding them would close a loop.
async function wouldCreateCycle(client, recipeId, componentIds) {
  if (!componentIds.length) return false;
  const { rows } = await client.query(
    `WITH RECURSIVE reach AS (
       SELECT id FROM recipes WHERE id = ANY($1::int[])
       UNION
       SELECT ri.component_recipe_id
         FROM recipe_ingredients ri
         JOIN reach r ON ri.recipe_id = r.id
        WHERE ri.component_recipe_id IS NOT NULL
     )
     SELECT 1 FROM reach WHERE id = $2::int LIMIT 1`,
    [componentIds, recipeId]
  );
  return rows.length > 0;
}

async function replaceIngredients(client, recipeId, ingredients) {
  const componentIds = ingredients
    .filter(ing => ing.component_recipe_id)
    .map(ing => Number(ing.component_recipe_id));

  if (await wouldCreateCycle(client, recipeId, componentIds)) {
    throw badRequest(
      'That would make the recipe an ingredient of itself, directly or through a sub-recipe.'
    );
  }

  await client.query('DELETE FROM recipe_ingredients WHERE recipe_id=$1', [recipeId]);
  for (const ing of ingredients) {
    await client.query(
      `INSERT INTO recipe_ingredients (recipe_id, item_id, component_recipe_id, qty)
       VALUES ($1,$2,$3,$4)`,
      [recipeId, ing.item_id, ing.component_recipe_id, ing.qty]
    );
  }
}

// Every recipe carries a `computed` block: cost and nutrition for the whole
// recipe and per serving, the propagated allergen and traces lists, and margin.
router.get('/', async (req, res) => {
  try {
    res.json(await loadGraph(pool));
  } catch (err) {
    sendError(res, err);
  }
});

router.post('/', async (req, res) => {
  const header = readHeader(req.body);
  const client = await pool.connect();
  try {
    const ingredients = readIngredients(req.body);
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO recipes (name, category, servings, time_minutes, price, description, instructions)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [header.name, header.category, header.servings, header.time_minutes,
       header.price, header.description, header.instructions]
    );
    await replaceIngredients(client, rows[0].id, ingredients);
    await client.query('COMMIT');

    const all = await loadGraph(pool);
    res.status(201).json(all.find(r => r.id === rows[0].id));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

router.put('/:id', async (req, res) => {
  const header = readHeader(req.body);
  const client = await pool.connect();
  try {
    const ingredients = readIngredients(req.body);
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE recipes SET name=$1, category=$2, servings=$3, time_minutes=$4,
              price=$5, description=$6, instructions=$7, updated_at=NOW()
        WHERE id=$8 RETURNING *`,
      [header.name, header.category, header.servings, header.time_minutes,
       header.price, header.description, header.instructions, req.params.id]
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Not found' });
    }
    await replaceIngredients(client, Number(req.params.id), ingredients);
    await client.query('COMMIT');

    const all = await loadGraph(pool);
    res.json(all.find(r => r.id === Number(req.params.id)));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    sendError(res, err);
  } finally {
    client.release();
  }
});

// recipe_ingredients.component_recipe_id uses ON DELETE RESTRICT: deleting a
// sub-recipe would silently change the cost of every dish built on it.
router.delete('/:id', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.name
         FROM recipe_ingredients ri
         JOIN recipes r ON r.id = ri.recipe_id
        WHERE ri.component_recipe_id = $1`,
      [req.params.id]
    );
    if (rows.length) {
      const names = rows.map(r => r.name).join(', ');
      return res.status(409).json({
        error: `This recipe is used as a sub-recipe by: ${names}. Remove it there first.`,
      });
    }
    await pool.query('DELETE FROM recipes WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    sendError(res, err);
  }
});

module.exports = router;
