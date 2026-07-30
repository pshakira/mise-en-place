const RECIPE_CATEGORIES = ['Starter','Main','Dessert','Side','Sauce','Prep / Sub-recipe'];

const RecipesPage = {
  data: [],
  inventory: [],
  filters: { text: '', category: '' },
  ingRows: [],

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Recipes</h2><p>Cost, nutrition and allergens, rolled up through sub-recipes</p></div>
        <div class="flex gap-8">
          <button class="btn btn-ghost btn-sm" onclick="RecipesPage.exportCSV()">Export CSV</button>
          <button class="btn btn-primary" onclick="RecipesPage.openForm()">+ New Recipe</button>
        </div>
      </div>
      <div class="flex gap-8 mb-18" style="flex-wrap:wrap">
        <div class="searchbar" style="flex:1">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input placeholder="Search recipes..." oninput="RecipesPage.filter('text', this.value)">
        </div>
        <select style="width:170px" onchange="RecipesPage.filter('category', this.value)">
          <option value="">All Categories</option>
          ${RECIPE_CATEGORIES.map(c=>`<option>${c}</option>`).join('')}
        </select>
      </div>
      <div id="recipes-grid" class="grid-3">${pageLoading()}</div>
    </div>`;
  },

  async load() {
    try {
      [this.data, this.inventory] = await Promise.all([API.getRecipes(), API.getInventory()]);
      this.renderGrid();
    } catch (e) { toast('Failed to load recipes: ' + e.message, 'error'); }
  },

  filter(key, val) { this.filters[key] = val; this.renderGrid(); },

  filtered() {
    const text = String(this.filters.text || '').toLowerCase();
    return this.data.filter(r =>
      (!text || r.name.toLowerCase().includes(text)) &&
      (!this.filters.category || r.category === this.filters.category)
    );
  },

  marginColour(margin) {
    if (margin === null || margin === undefined) return 'var(--text2)';
    return margin > 60 ? 'var(--green)' : margin > 40 ? 'var(--accent)' : 'var(--red)';
  },

  renderGrid() {
    const grid = document.getElementById('recipes-grid');
    const rows = this.filtered();
    if (!rows.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
        <p style="margin-bottom:12px">No recipes yet</p>
        <button class="btn btn-primary" onclick="RecipesPage.openForm()">Create first recipe</button>
      </div>`; return;
    }
    grid.innerHTML = rows.map(r => {
      // A cycle means the rollup could not run; say so instead of showing zeros.
      if (!r.computed) {
        return `<div class="recipe-card">
          <div class="recipe-card-header"><div style="font-family:'Playfair Display',serif;font-size:16px;color:var(--accent)">${r.name}</div></div>
          <div class="recipe-card-body">
            <p style="color:var(--red);font-size:12px">${r.cycle_error || 'Could not be costed.'}</p>
            <div style="margin-top:10px"><button class="btn btn-ghost btn-sm" onclick="RecipesPage.openForm(${r.id})">Fix ingredients</button></div>
          </div>
        </div>`;
      }

      const c = r.computed;
      const margin = c.margin_percent;
      const subCount = c.lines.filter(l => l.kind === 'recipe').length;

      return `<div class="recipe-card" onclick="RecipesPage.viewRecipe(${r.id})">
        <div class="recipe-card-header">
          <div class="flex-between">
            <div>
              <div style="font-family:'Playfair Display',serif;font-size:16px;color:var(--accent)">${r.name}</div>
              <div class="text-sm" style="margin-top:2px;text-transform:uppercase;letter-spacing:.5px">
                ${r.category || '—'} · ${r.servings} srv · ${r.time_minutes||'?'}min${subCount ? ` · ${subCount} sub` : ''}
              </div>
            </div>
            <div style="text-align:right">
              <div style="font-size:18px;font-family:'Playfair Display',serif">${Math.round(c.per_serving.cal)}</div>
              <div class="text-sm">kcal/srv</div>
            </div>
          </div>
        </div>
        <div class="recipe-card-body">
          ${r.description ? `<p class="text-sm" style="margin-bottom:10px">${r.description}</p>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11px;margin-bottom:10px">
            <div><div class="text-sm">Protein</div><strong>${fmt(c.per_serving.protein, 1)}g</strong></div>
            <div><div class="text-sm">Carbs</div><strong>${fmt(c.per_serving.carbs, 1)}g</strong></div>
            <div><div class="text-sm">Fat</div><strong>${fmt(c.per_serving.fat, 1)}g</strong></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:6px">
            <span class="text-sm">Cost/srv: <strong style="color:var(--text)">${fmtEur(c.per_serving.cost)}</strong></span>
            ${r.price ? `<span class="text-sm">Price: <strong style="color:var(--accent)">${fmtEur(r.price)}</strong></span>` : ''}
          </div>
          ${margin !== null ? `<div style="font-size:10px;color:${this.marginColour(margin)}">Margin: ${fmt(margin, 1)}%</div>` : ''}
          ${c.allergens.length ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:3px">${allergenTags(c.allergens, 'font-size:9px')}</div>` : ''}
          ${c.traces.length ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:3px">${traceTags(c.traces, 'font-size:9px')}</div>` : ''}
          <div style="margin-top:10px;display:flex;gap:6px">
            <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation();RecipesPage.openForm(${r.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="event.stopPropagation();RecipesPage.delete(${r.id})">Del</button>
          </div>
        </div>
      </div>`;
    }).join('');
  },

  viewRecipe(id) {
    const r = this.data.find(x => x.id === id);
    if (!r || !r.computed) return;
    const c = r.computed;
    const margin = c.margin_percent;

    const lineRows = c.lines.map(line => `<tr>
      <td>${line.kind === 'recipe' ? '↳ ' : ''}${line.label}
        ${line.kind === 'recipe' ? '<span class="tag tag-cat" style="font-size:9px">sub-recipe</span>' : ''}</td>
      <td>${fmt(line.qty, line.kind === 'recipe' ? 2 : 1)} ${line.unit}</td>
      <td>${fmtEur(line.cost)}</td>
      <td>${Math.round(line.cal)} kcal</td>
      <td>${fmt(line.protein, 1)}g</td>
      <td>${fmt(line.carbs, 1)}g</td>
      <td>${fmt(line.fat, 1)}g</td>
      <td style="white-space:normal">${allergenTags(line.allergens, 'font-size:9px')}</td>
    </tr>`).join('');

    openModal(`
      <div class="flex-between mb-14">
        <div>
          <h3 style="font-size:22px;margin-bottom:2px">${r.name}</h3>
          <p class="text-sm">${r.category || '—'} · ${r.servings} servings · ${r.time_minutes||'?'} min</p>
        </div>
        ${r.price ? `<div style="text-align:right"><div style="font-size:18px;font-family:'Playfair Display',serif;color:var(--accent)">${fmtEur(r.price)}</div><div class="text-sm">menu price</div></div>` : ''}
      </div>
      ${r.description ? `<p style="color:var(--text2);font-size:13px;margin-bottom:16px">${r.description}</p>` : ''}

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Ingredients &amp; Cost Breakdown</p>
      <div class="tbl-wrap" style="margin-bottom:16px"><table class="nutr-table">
        <thead><tr><th>Ingredient</th><th>Qty</th><th>Cost</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th><th>Allergens</th></tr></thead>
        <tbody>${lineRows || '<tr><td colspan="8" class="empty-state">No ingredients</td></tr>'}</tbody>
        <tr class="total">
          <td><strong>Total (whole recipe)</strong></td><td>—</td>
          <td>${fmtEur(c.total.cost)}</td><td>${Math.round(c.total.cal)} kcal</td>
          <td>${fmt(c.total.protein, 1)}g</td><td>${fmt(c.total.carbs, 1)}g</td><td>${fmt(c.total.fat, 1)}g</td><td>—</td>
        </tr>
      </table></div>
      <p class="form-note" style="margin-bottom:16px">Ingredient costs include each item's yield, so they reflect
      what you buy rather than what reaches the plate. Costs move with the latest purchase price.</p>

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Nutrition per Serving</p>
      <div style="background:var(--surface2);border:1px solid var(--border2);border-radius:var(--r);padding:16px;margin-bottom:14px">
        <div style="font-size:20px;font-weight:600;font-family:'Playfair Display',serif;margin-bottom:10px">${Math.round(c.per_serving.cal)} <span class="text-sm">kcal per serving</span></div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;font-size:11px">
          ${[['Protein',c.per_serving.protein,'g','var(--blue)'],['Carbs',c.per_serving.carbs,'g','var(--green)'],['Fat',c.per_serving.fat,'g','var(--accent)'],['Fiber',c.per_serving.fiber,'g','var(--purple)'],['Sodium',c.per_serving.sodium,'mg','var(--red)']].map(([l,v,u,col])=>
            `<div style="text-align:center"><div style="font-size:16px;font-weight:600;color:${col}">${fmt(v, 1)}</div><div class="text-sm">${l} (${u})</div></div>`).join('')}
        </div>
      </div>

      ${margin !== null ? `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px">
        <div class="card-sm"><div class="stat-label">Cost/serving</div><div style="font-size:16px;font-family:'Playfair Display',serif">${fmtEur(c.per_serving.cost)}</div></div>
        <div class="card-sm"><div class="stat-label">Menu price</div><div style="font-size:16px;font-family:'Playfair Display',serif;color:var(--accent)">${fmtEur(r.price)}</div></div>
        <div class="card-sm"><div class="stat-label">Gross margin</div><div style="font-size:16px;font-family:'Playfair Display',serif;color:${this.marginColour(margin)}">${fmt(margin, 1)}%</div></div>
      </div>` : ''}

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Allergen Declaration</p>
      <div style="margin-bottom:6px">${c.allergens.length
        ? allergenTags(c.allergens, 'margin:2px')
        : '<span style="color:var(--green);font-size:12px">No allergens from any ingredient</span>'}</div>
      ${c.traces.length ? `<div style="margin-bottom:6px"><span class="text-sm">May contain: </span>${traceTags(c.traces, 'margin:2px')}</div>` : ''}
      <p class="form-note" style="margin-bottom:14px">Propagated automatically from ingredients, including through
      sub-recipes. Not verified against labelling regulation — see docs/PRD.md §12 R1 before printing a label.</p>

      ${r.instructions ? `
        <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Instructions</p>
        <div style="background:var(--surface2);border-radius:var(--r2);padding:14px;font-size:12px;color:var(--text2);line-height:1.8;white-space:pre-line">${r.instructions}</div>` : ''}
    `, { wide: true });
  },

  openForm(id) {
    const r = id ? this.data.find(x => x.id === id) : null;
    this.ingRows = [];
    // Remembered so the sub-recipe list can exclude the recipe being edited.
    this.editingId = id || null;

    openModal(`
      <h3>${r ? 'Edit Recipe' : 'New Recipe'}</h3>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Recipe Name</label><input id="f-name" value="${r?.name||''}" placeholder="Grilled Salmon"></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${optionsHTML(RECIPE_CATEGORIES, r?.category)}</select>
        </div>
        <div class="form-group"><label>Menu Price (€)</label><input type="number" id="f-price" value="${r?.price ?? ''}" placeholder="0.00" step="0.01"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Servings</label><input type="number" id="f-servings" value="${r?.servings || 4}" min="1"></div>
        <div class="form-group"><label>Prep + Cook Time (min)</label><input type="number" id="f-time" value="${r?.time_minutes || ''}"></div>
      </div>
      <div class="form-group mb-14"><label>Description</label><textarea id="f-desc" rows="2">${r?.description||''}</textarea></div>
      <hr class="divider">
      <div class="flex-between mb-14">
        <div>
          <strong style="font-size:13px">Ingredients</strong>
          <p class="form-note" style="margin:2px 0 0">Inventory items are measured in their recipe unit.
          A sub-recipe is measured in <em>servings</em> of that recipe.</p>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="RecipesPage.addIngRow()">+ Add ingredient</button>
      </div>
      <div id="ing-rows" class="line-rows"></div>
      <hr class="divider">
      <div class="form-group"><label>Instructions</label><textarea id="f-instructions" rows="4">${r?.instructions||''}</textarea></div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="RecipesPage.save(${id||'null'})">Save Recipe</button>
      </div>`, { wide: true });

    if (r?.ingredients?.length) {
      r.ingredients.forEach(ing => this.addIngRow(
        ing.item_id ? `item:${ing.item_id}` : `recipe:${ing.component_recipe_id}`,
        ing.qty
      ));
    } else {
      this.addIngRow();
    }
  },

  // One select for both kinds of ingredient, grouped. The encoded value
  // ("item:12" / "recipe:3") keeps the two namespaces from colliding.
  ingredientOptions(selectedValue, currentRecipeId) {
    const itemOpts = this.inventory.map(i =>
      `<option value="item:${i.id}" ${selectedValue === `item:${i.id}` ? 'selected' : ''}>${i.name} (${i.recipe_unit})</option>`).join('');
    const recipeOpts = this.data
      .filter(r => r.id !== currentRecipeId)
      .map(r => `<option value="recipe:${r.id}" ${selectedValue === `recipe:${r.id}` ? 'selected' : ''}>${r.name}</option>`).join('');
    return `<option value="">— Select ingredient —</option>
      <optgroup label="Inventory">${itemOpts}</optgroup>
      ${recipeOpts ? `<optgroup label="Sub-recipes">${recipeOpts}</optgroup>` : ''}`;
  },

  addIngRow(value = '', qty = '') {
    const rowId = `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
    this.ingRows.push(rowId);

    const currentId = this.editingId || null;
    const row = document.createElement('div');
    row.id = 'ing-' + rowId;
    row.className = 'line-row line-row-ing';
    row.innerHTML = `
      <select data-role="ref" onchange="RecipesPage.onRefChange('${rowId}')">
        ${this.ingredientOptions(value, currentId)}
      </select>
      <input data-role="qty" type="number" step="0.001" placeholder="Qty" value="${qty}">
      <span data-role="unit" class="line-unit"></span>
      <button class="btn btn-danger btn-sm" style="padding:5px;justify-content:center"
              onclick="RecipesPage.removeIngRow('${rowId}')">✕</button>`;
    document.getElementById('ing-rows').appendChild(row);
    this.onRefChange(rowId);
  },

  onRefChange(rowId) {
    const row = document.getElementById('ing-' + rowId);
    if (!row) return;
    const value = row.querySelector('[data-role=ref]').value;
    const unitEl = row.querySelector('[data-role=unit]');
    if (value.startsWith('item:')) {
      const item = this.inventory.find(i => String(i.id) === value.slice(5));
      unitEl.textContent = item ? item.recipe_unit : '';
    } else if (value.startsWith('recipe:')) {
      unitEl.textContent = 'servings';
    } else {
      unitEl.textContent = '';
    }
  },

  removeIngRow(rowId) {
    const el = document.getElementById('ing-' + rowId);
    if (el) el.remove();
    this.ingRows = this.ingRows.filter(r => r !== rowId);
  },

  async save(id) {
    const ingredients = [];
    for (const rowId of this.ingRows) {
      const row = document.getElementById('ing-' + rowId);
      if (!row) continue;
      const value = row.querySelector('[data-role=ref]').value;
      const qty = parseFloat(row.querySelector('[data-role=qty]').value);
      if (!value || !Number.isFinite(qty) || qty <= 0) continue;
      if (value.startsWith('item:')) {
        ingredients.push({ item_id: parseInt(value.slice(5), 10), qty });
      } else {
        ingredients.push({ component_recipe_id: parseInt(value.slice(7), 10), qty });
      }
    }

    const data = {
      name: document.getElementById('f-name').value || 'Untitled',
      category: document.getElementById('f-category').value,
      servings: parseInt(document.getElementById('f-servings').value, 10) || 1,
      time_minutes: parseInt(document.getElementById('f-time').value, 10) || 0,
      price: document.getElementById('f-price').value || null,
      description: document.getElementById('f-desc').value,
      instructions: document.getElementById('f-instructions').value,
      ingredients,
    };

    try {
      if (id) await API.updateRecipe(id, data);
      else await API.createRecipe(data);
      closeModal();
      // A sub-recipe change alters every parent's cost, so reload the graph.
      await this.load();
      toast(id ? 'Recipe updated' : 'Recipe created');
    } catch (e) { toast(e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this recipe?')) return;
    try {
      await API.deleteRecipe(id);
      await this.load();
      toast('Recipe deleted');
    } catch (e) { toast(e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Name','Category','Servings','Time(min)','Menu Price','Cost/Serving','Margin %',
       'Cal/Serving','Protein/Serving','Carbs/Serving','Fat/Serving','Allergens','May contain'],
      this.data.map(r => {
        const c = r.computed;
        if (!c) return [r.name, r.category, r.servings, r.time_minutes, r.price || '', 'not costed', '', '', '', '', '', '', ''];
        return [r.name, r.category, r.servings, r.time_minutes, r.price || '',
          fmt(c.per_serving.cost), c.margin_percent === null ? '' : fmt(c.margin_percent, 1),
          Math.round(c.per_serving.cal), fmt(c.per_serving.protein, 1),
          fmt(c.per_serving.carbs, 1), fmt(c.per_serving.fat, 1),
          c.allergens.join('; '), c.traces.join('; ')];
      })
    );
    downloadCSV(csv, 'recipes.csv');
    toast('Recipes exported');
  }
};
