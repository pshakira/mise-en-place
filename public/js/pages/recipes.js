const RecipesPage = {
  data: [],
  inventory: [],
  filters: { text: '', category: '' },
  ingRows: [],

  render() {
    return `<div class="page">
      <div class="page-header flex-between">
        <div><h2>Recipes</h2><p>Build dishes and auto-generate nutrition &amp; cost data</p></div>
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
        <select style="width:140px" onchange="RecipesPage.filter('category', this.value)">
          <option value="">All Categories</option>
          ${['Starter','Main','Dessert','Side','Sauce'].map(c=>`<option>${c}</option>`).join('')}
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
    return this.data.filter(r =>
      (!this.filters.text || r.name.toLowerCase().includes(this.filters.text.toLowerCase())) &&
      (!this.filters.category || r.category === this.filters.category)
    );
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
      const n = calcNutrition(r);
      const allergens = getRecipeAllergens(r);
      const margin = r.price ? ((parseFloat(r.price) - n.costPS) / parseFloat(r.price) * 100) : null;
      return `<div class="recipe-card" onclick="RecipesPage.viewRecipe(${r.id})">
        <div class="recipe-card-header">
          <div class="flex-between">
            <div>
              <div style="font-family:'Playfair Display',serif;font-size:16px;color:var(--accent)">${r.name}</div>
              <div class="text-sm" style="margin-top:2px;text-transform:uppercase;letter-spacing:.5px">${r.category} · ${r.servings} srv · ${r.time_minutes||'?'}min</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:18px;font-family:'Playfair Display',serif">${Math.round(n.calPS)}</div>
              <div class="text-sm">kcal/srv</div>
            </div>
          </div>
        </div>
        <div class="recipe-card-body">
          ${r.description ? `<p class="text-sm" style="margin-bottom:10px">${r.description}</p>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:11px;margin-bottom:10px">
            <div><div class="text-sm">Protein</div><strong>${n.proteinPS.toFixed(1)}g</strong></div>
            <div><div class="text-sm">Carbs</div><strong>${n.carbsPS.toFixed(1)}g</strong></div>
            <div><div class="text-sm">Fat</div><strong>${n.fatPS.toFixed(1)}g</strong></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:6px">
            <span class="text-sm">Cost/srv: <strong style="color:var(--text)">${fmtEur(n.costPS)}</strong></span>
            ${r.price ? `<span class="text-sm">Price: <strong style="color:var(--accent)">${fmtEur(r.price)}</strong></span>` : ''}
          </div>
          ${margin !== null ? `<div style="font-size:10px;color:${margin>60?'var(--green)':margin>40?'var(--accent)':'var(--red)'}">Margin: ${margin.toFixed(1)}%</div>` : ''}
          ${allergens.length ? `<div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:3px">${allergens.map(a=>`<span class="tag tag-allergen" style="font-size:9px">${a}</span>`).join('')}</div>` : ''}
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
    const n = calcNutrition(r);
    const allergens = getRecipeAllergens(r);
    const margin = r.price ? ((parseFloat(r.price) - n.costPS) / parseFloat(r.price) * 100) : null;

    const ingRows = (r.ingredients || []).map(ing => {
      const f = ing.qty / 100;
      const unitFactor = ['kg','L'].includes(ing.unit) ? ing.qty / 1000 : ing.qty / 100;
      return `<tr>
        <td>${ing.item_name}</td>
        <td>${ing.qty}g/mL</td>
        <td>${fmtEur((parseFloat(ing.cost)||0) * unitFactor)}</td>
        <td>${Math.round((parseFloat(ing.cal)||0) * f)} kcal</td>
        <td>${((parseFloat(ing.protein)||0)*f).toFixed(1)}g</td>
        <td>${((parseFloat(ing.carbs)||0)*f).toFixed(1)}g</td>
        <td>${((parseFloat(ing.fat)||0)*f).toFixed(1)}g</td>
        <td style="white-space:normal">${(ing.allergens||[]).map(a=>`<span class="tag tag-allergen" style="font-size:9px">${a}</span>`).join(' ')}</td>
      </tr>`;
    }).join('');

    openModal(`
      <div class="flex-between mb-14">
        <div>
          <h3 style="font-size:22px;margin-bottom:2px">${r.name}</h3>
          <p class="text-sm">${r.category} · ${r.servings} servings · ${r.time_minutes||'?'} min</p>
        </div>
        ${r.price ? `<div style="text-align:right"><div style="font-size:18px;font-family:'Playfair Display',serif;color:var(--accent)">${fmtEur(r.price)}</div><div class="text-sm">menu price</div></div>` : ''}
      </div>
      ${r.description ? `<p style="color:var(--text2);font-size:13px;margin-bottom:16px">${r.description}</p>` : ''}

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Ingredients &amp; Cost Breakdown</p>
      <div class="tbl-wrap" style="margin-bottom:16px"><table class="nutr-table">
        <thead><tr><th>Ingredient</th><th>Qty</th><th>Cost</th><th>Calories</th><th>Protein</th><th>Carbs</th><th>Fat</th><th>Allergens</th></tr></thead>
        <tbody>${ingRows}</tbody>
        <tr class="total">
          <td><strong>Total (whole recipe)</strong></td><td>—</td>
          <td>${fmtEur(n.cost)}</td><td>${Math.round(n.cal)} kcal</td>
          <td>${n.protein.toFixed(1)}g</td><td>${n.carbs.toFixed(1)}g</td><td>${n.fat.toFixed(1)}g</td><td>—</td>
        </tr>
      </table></div>

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Nutrition per Serving</p>
      <div style="background:var(--surface2);border:1px solid var(--border2);border-radius:var(--r);padding:16px;margin-bottom:14px">
        <div style="font-size:20px;font-weight:600;font-family:'Playfair Display',serif;margin-bottom:10px">${Math.round(n.calPS)} <span class="text-sm">kcal per serving</span></div>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;font-size:11px">
          ${[['Protein',n.proteinPS,'g','var(--blue)'],['Carbs',n.carbsPS,'g','var(--green)'],['Fat',n.fatPS,'g','var(--accent)'],['Fiber',n.fiberPS,'g','var(--purple)'],['Sodium',n.sodiumPS,'mg','var(--red)']].map(([l,v,u,c])=>
            `<div style="text-align:center"><div style="font-size:16px;font-weight:600;color:${c}">${v.toFixed(1)}</div><div class="text-sm">${l} (${u})</div></div>`).join('')}
        </div>
      </div>

      ${margin !== null ? `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:14px">
        <div class="card-sm"><div class="stat-label">Cost/serving</div><div style="font-size:16px;font-family:'Playfair Display',serif">${fmtEur(n.costPS)}</div></div>
        <div class="card-sm"><div class="stat-label">Menu price</div><div style="font-size:16px;font-family:'Playfair Display',serif;color:var(--accent)">${fmtEur(r.price)}</div></div>
        <div class="card-sm"><div class="stat-label">Gross margin</div><div style="font-size:16px;font-family:'Playfair Display',serif;color:${margin>60?'var(--green)':margin>40?'var(--accent)':'var(--red)'}">${margin.toFixed(1)}%</div></div>
      </div>` : ''}

      <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Allergen Declaration</p>
      <div style="margin-bottom:14px">${allergens.length
        ? allergens.map(a=>`<span class="tag tag-allergen" style="margin:2px">${a}</span>`).join('')
        : '<span style="color:var(--green);font-size:12px">No allergens detected from ingredients</span>'}</div>

      ${r.instructions ? `
        <p class="text-sm" style="text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Instructions</p>
        <div style="background:var(--surface2);border-radius:var(--r2);padding:14px;font-size:12px;color:var(--text2);line-height:1.8;white-space:pre-line">${r.instructions}</div>` : ''}
    `, { wide: true });
  },

  openForm(id) {
    const r = id ? this.data.find(x => x.id === id) : null;
    this.ingRows = [];

    openModal(`
      <h3>${r ? 'Edit Recipe' : 'New Recipe'}</h3>
      <div class="form-row form-row-3 mb-14">
        <div class="form-group"><label>Recipe Name</label><input id="f-name" value="${r?.name||''}" placeholder="Grilled Salmon"></div>
        <div class="form-group"><label>Category</label>
          <select id="f-category">${['Starter','Main','Dessert','Side','Sauce'].map(c=>`<option ${r?.category===c?'selected':''}>${c}</option>`).join('')}</select>
        </div>
        <div class="form-group"><label>Menu Price (€)</label><input type="number" id="f-price" value="${r?.price||''}" placeholder="0.00" step="0.01"></div>
      </div>
      <div class="form-row form-row-2 mb-14">
        <div class="form-group"><label>Servings</label><input type="number" id="f-servings" value="${r?.servings||4}"></div>
        <div class="form-group"><label>Prep + Cook Time (min)</label><input type="number" id="f-time" value="${r?.time_minutes||''}"></div>
      </div>
      <div class="form-group mb-14"><label>Description</label><textarea id="f-desc" rows="2">${r?.description||''}</textarea></div>
      <hr class="divider">
      <div class="flex-between mb-14">
        <p style="font-size:12px;color:var(--text3)">Ingredients</p>
        <button class="btn btn-ghost btn-sm" onclick="RecipesPage.addIngRow()">+ Add ingredient</button>
      </div>
      <div id="ing-rows" style="display:flex;flex-direction:column;gap:7px;margin-bottom:14px"></div>
      <hr class="divider">
      <div class="form-group"><label>Instructions</label><textarea id="f-instructions" rows="4">${r?.instructions||''}</textarea></div>
      <div class="modal-footer">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary" onclick="RecipesPage.save(${id||'null'})">Save Recipe</button>
      </div>`, { wide: true });

    // Add existing ingredients or one blank row
    if (r?.ingredients?.length) {
      r.ingredients.forEach(ing => this.addIngRow(ing.item_id, ing.qty));
    } else {
      this.addIngRow();
    }
  },

  addIngRow(itemId = '', qty = '') {
    const rowId = Date.now() + Math.random();
    this.ingRows.push(rowId);
    const opts = this.inventory.map(i => `<option value="${i.id}" ${i.id == itemId ? 'selected' : ''}>${i.name} (${i.unit})</option>`).join('');
    const row = document.createElement('div');
    row.id = 'ing-' + rowId;
    row.style.cssText = 'display:grid;grid-template-columns:1fr 110px 34px;gap:7px;align-items:center';
    row.innerHTML = `
      <select style="width:100%"><option value="">— Select ingredient —</option>${opts}</select>
      <input type="number" placeholder="Qty (g/mL)" value="${qty}" style="width:100%">
      <button class="btn btn-danger btn-sm" style="padding:5px;justify-content:center" onclick="RecipesPage.removeIngRow(${rowId})">✕</button>`;
    document.getElementById('ing-rows').appendChild(row);
  },

  removeIngRow(id) {
    const el = document.getElementById('ing-' + id);
    if (el) el.remove();
    this.ingRows = this.ingRows.filter(r => r !== id);
  },

  async save(id) {
    const ingredients = [];
    for (const rowId of this.ingRows) {
      const row = document.getElementById('ing-' + rowId);
      if (!row) continue;
      const sel = row.querySelector('select'), qty = row.querySelector('input[type=number]');
      if (sel?.value && qty?.value) ingredients.push({ item_id: parseInt(sel.value), qty: parseFloat(qty.value) });
    }
    const data = {
      name: document.getElementById('f-name').value || 'Untitled',
      category: document.getElementById('f-category').value,
      servings: parseInt(document.getElementById('f-servings').value) || 4,
      time_minutes: parseInt(document.getElementById('f-time').value) || 0,
      price: document.getElementById('f-price').value || null,
      description: document.getElementById('f-desc').value,
      instructions: document.getElementById('f-instructions').value,
      ingredients,
    };
    try {
      if (id) { const u = await API.updateRecipe(id, data); this.data = this.data.map(r => r.id === id ? u : r); }
      else { const c = await API.createRecipe(data); this.data.push(c); }
      closeModal(); this.renderGrid();
      toast(id ? 'Recipe updated' : 'Recipe created');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  async delete(id) {
    if (!confirm('Delete this recipe?')) return;
    try {
      await API.deleteRecipe(id);
      this.data = this.data.filter(r => r.id !== id);
      this.renderGrid(); toast('Recipe deleted');
    } catch (e) { toast('Error: ' + e.message, 'error'); }
  },

  exportCSV() {
    const csv = toCSV(
      ['Name','Category','Servings','Time(min)','Menu Price','Cost/Serving','Cal/Serving','Protein/Serving','Carbs/Serving','Fat/Serving','Allergens'],
      this.data.map(r => {
        const n = calcNutrition(r);
        return [r.name, r.category, r.servings, r.time_minutes, r.price||'', n.costPS.toFixed(2), Math.round(n.calPS), n.proteinPS.toFixed(1), n.carbsPS.toFixed(1), n.fatPS.toFixed(1), getRecipeAllergens(r).join('; ')];
      })
    );
    downloadCSV(csv, 'recipes.csv');
    toast('Recipes exported');
  }
};
