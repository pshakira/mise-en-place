const ALLERGENS = ['Gluten','Crustaceans','Eggs','Fish','Peanuts','Soybeans','Milk','Nuts','Celery','Mustard','Sesame','Sulphites','Lupin','Molluscs'];

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function openModal(html, opts = {}) {
  const wideClass = opts.wide ? ' modal-wide' : '';
  const container = document.getElementById('modal-container');
  container.innerHTML = `
    <div class="modal-bg" id="modal-overlay">
      <div class="modal${wideClass}">
        <button class="modal-close" onclick="closeModal()">&times;</button>
        ${html}
      </div>
    </div>`;
  document.getElementById('modal-overlay').addEventListener('click', e => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
}

function closeModal() {
  document.getElementById('modal-container').innerHTML = '';
}

function allergenCheckboxesHTML(selected = []) {
  return `<div class="allergen-grid">${ALLERGENS.map(a => `
    <label class="allergen-cb">
      <input type="checkbox" value="${a}" ${selected.includes(a) ? 'checked' : ''}> ${a}
    </label>`).join('')}</div>`;
}

function getCheckedAllergens() {
  return [...document.querySelectorAll('.allergen-cb input:checked')].map(el => el.value);
}

function calcNutrition(recipe) {
  let cal = 0, protein = 0, carbs = 0, fat = 0, fiber = 0, sodium = 0, cost = 0;
  for (const ing of (recipe.ingredients || [])) {
    const f = ing.qty / 100;
    cal     += (parseFloat(ing.cal) || 0) * f;
    protein += (parseFloat(ing.protein) || 0) * f;
    carbs   += (parseFloat(ing.carbs) || 0) * f;
    fat     += (parseFloat(ing.fat) || 0) * f;
    fiber   += (parseFloat(ing.fiber) || 0) * f;
    sodium  += (parseFloat(ing.sodium) || 0) * f;
    // cost: item cost is per unit (kg/L/unit). qty is in g/mL so divide by 1000 for kg/L
    const unitFactor = ['kg','L'].includes(ing.unit) ? ing.qty / 1000 : ing.qty / 100;
    cost += (parseFloat(ing.cost) || 0) * unitFactor;
  }
  const s = recipe.servings || 1;
  return { cal, protein, carbs, fat, fiber, sodium, cost,
    calPS: cal/s, proteinPS: protein/s, carbsPS: carbs/s,
    fatPS: fat/s, fiberPS: fiber/s, sodiumPS: sodium/s, costPS: cost/s };
}

function getRecipeAllergens(recipe) {
  const set = new Set();
  (recipe.ingredients || []).forEach(ing => (ing.allergens || []).forEach(a => set.add(a)));
  return [...set];
}

function toCSV(headers, rows) {
  const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return [headers, ...rows].map(r => r.map(esc).join(',')).join('\n');
}

function downloadCSV(content, filename) {
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(content);
  a.download = filename;
  a.click();
}

function fmt(n, dec = 2) { return parseFloat(n || 0).toFixed(dec); }
function fmtEur(n) { return '€' + fmt(n); }

function statusTag(status) {
  const cls = { Paid: 'tag-paid', Pending: 'tag-pending', Overdue: 'tag-overdue' }[status] || 'tag-cat';
  return `<span class="tag ${cls}">${status}</span>`;
}

function pageLoading() {
  return `<div class="page-loading"><div class="spinner"></div> Loading...</div>`;
}
