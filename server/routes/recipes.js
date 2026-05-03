const express = require('express');
const router = express.Router();
const { pool } = require('../db');

// GET all recipes with ingredients
router.get('/', async (req, res) => {
  try {
    const { rows: recipes } = await pool.query('SELECT * FROM recipes ORDER BY name ASC');

    const { rows: ingredients } = await pool.query(`
      SELECT ri.*, i.name AS item_name, i.unit, i.cal, i.protein, i.carbs,
             i.fat, i.fiber, i.sodium, i.cost, i.allergens
      FROM recipe_ingredients ri
      JOIN inventory i ON ri.item_id = i.id
    `);

    const ingByRecipe = {};
    ingredients.forEach(ing => {
      if (!ingByRecipe[ing.recipe_id]) ingByRecipe[ing.recipe_id] = [];
      ingByRecipe[ing.recipe_id].push(ing);
    });

    const result = recipes.map(r => ({
      ...r,
      ingredients: ingByRecipe[r.id] || [],
    }));

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST create recipe
router.post('/', async (req, res) => {
  const { name, category, servings, time_minutes, price, description, instructions, ingredients } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO recipes (name, category, servings, time_minutes, price, description, instructions)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [name, category, servings, time_minutes, price || null, description, instructions]
    );
    const recipe = rows[0];

    if (ingredients && ingredients.length) {
      for (const ing of ingredients) {
        await client.query(
          'INSERT INTO recipe_ingredients (recipe_id, item_id, qty) VALUES ($1,$2,$3)',
          [recipe.id, ing.item_id, ing.qty]
        );
      }
    }

    await client.query('COMMIT');

    // Return with ingredients joined
    const { rows: ingRows } = await pool.query(`
      SELECT ri.*, i.name AS item_name, i.unit, i.cal, i.protein, i.carbs,
             i.fat, i.fiber, i.sodium, i.cost, i.allergens
      FROM recipe_ingredients ri
      JOIN inventory i ON ri.item_id = i.id
      WHERE ri.recipe_id = $1
    `, [recipe.id]);

    res.status(201).json({ ...recipe, ingredients: ingRows });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// PUT update recipe
router.put('/:id', async (req, res) => {
  const { name, category, servings, time_minutes, price, description, instructions, ingredients } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `UPDATE recipes SET name=$1, category=$2, servings=$3, time_minutes=$4,
       price=$5, description=$6, instructions=$7, updated_at=NOW()
       WHERE id=$8 RETURNING *`,
      [name, category, servings, time_minutes, price || null, description, instructions, req.params.id]
    );
    if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Not found' }); }

    // Replace ingredients
    await client.query('DELETE FROM recipe_ingredients WHERE recipe_id=$1', [req.params.id]);
    if (ingredients && ingredients.length) {
      for (const ing of ingredients) {
        await client.query(
          'INSERT INTO recipe_ingredients (recipe_id, item_id, qty) VALUES ($1,$2,$3)',
          [req.params.id, ing.item_id, ing.qty]
        );
      }
    }

    await client.query('COMMIT');

    const { rows: ingRows } = await pool.query(`
      SELECT ri.*, i.name AS item_name, i.unit, i.cal, i.protein, i.carbs,
             i.fat, i.fiber, i.sodium, i.cost, i.allergens
      FROM recipe_ingredients ri
      JOIN inventory i ON ri.item_id = i.id
      WHERE ri.recipe_id = $1
    `, [req.params.id]);

    res.json({ ...rows[0], ingredients: ingRows });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// DELETE recipe
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM recipes WHERE id=$1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
