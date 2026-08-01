// The EU 14. This list is a convenience for data entry, not a compliance
// reference — see docs/PRD.md §12 R1 before it drives a printed label.
const ALLERGENS = ['Gluten','Crustaceans','Eggs','Fish','Peanuts','Soybeans','Milk','Nuts','Celery','Mustard','Sesame','Sulphites','Lupin','Molluscs'];

// 'lt' is included because that is the vocabulary the Ingredients cost sheet
// uses; it is the same thing as 'L' and both are accepted.
const PURCHASE_UNITS = ['kg','g','lt','L','mL','case','box','unit','dozen'];
const RECIPE_UNITS = ['g','mL','unit'];

// Cost and nutrition are computed on the server (server/lib/costing.js) and
// arrive on each recipe as `computed`. There is deliberately no second
// implementation here: two copies of the costing rules drift, and the point of
// this revision is a food cost figure that can be trusted.

function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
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

// `group` scopes the checkboxes so allergens and traces can coexist in one form.
function allergenCheckboxesHTML(selected = [], group = 'allergens') {
  return `<div class="allergen-grid">${ALLERGENS.map(a => `
    <label class="allergen-cb cb-${group}">
      <input type="checkbox" value="${a}" ${selected.includes(a) ? 'checked' : ''}> ${a}
    </label>`).join('')}</div>`;
}

function getCheckedAllergens(group = 'allergens') {
  return [...document.querySelectorAll(`.cb-${group} input:checked`)].map(el => el.value);
}

function optionsHTML(values, selected) {
  return values.map(v => `<option value="${v}" ${v === selected ? 'selected' : ''}>${v}</option>`).join('');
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

// Cost per recipe unit is often a fraction of a cent, so it needs more decimals
// than a menu price.
function fmtUnitCost(n) { return '€' + parseFloat(n || 0).toFixed(4); }

function fmtPct(n, dec = 1) {
  if (n === null || n === undefined) return '—';
  const value = parseFloat(n);
  return (value > 0 ? '+' : '') + value.toFixed(dec) + '%';
}

function fmtDate(value) {
  if (!value) return '—';
  return String(value).split('T')[0];
}

// The dot carries the colour and the word carries the meaning, so the status is
// still readable if the two hues are hard to tell apart.
function statusTag(status) {
  const cls = { Paid: 'tag-paid', Pending: 'tag-pending', Overdue: 'tag-overdue' }[status] || 'tag-cat';
  return `<span class="tag ${cls}"><span class="status-dot"></span>${String(status || '').toUpperCase()}</span>`;
}

function allergenTags(list, extraStyle = '') {
  return (list || []).map(a =>
    `<span class="tag tag-allergen" style="${extraStyle}">${a}</span>`).join(' ');
}

function traceTags(list, extraStyle = '') {
  return (list || []).map(a =>
    `<span class="tag tag-trace" style="${extraStyle}">${a}</span>`).join(' ');
}

function pageLoading() {
  return `<div class="page-loading"><div class="spinner"></div> Loading...</div>`;
}

// Reads a File into { base64, mediaType } for the extraction endpoint.
function readImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file'));
    reader.onload = () => {
      const result = String(reader.result);
      resolve({ base64: result.replace(/^data:[^;]+;base64,/, ''), mediaType: file.type });
    };
    reader.readAsDataURL(file);
  });
}

// The vision model reads at most 2576px on the long edge, so a 12-megapixel phone
// photo is downscaled before upload: same legibility, a fraction of the payload.
// Re-encoding to JPEG also normalises formats the API doesn't accept, when the
// browser can decode them at all.
const MAX_IMAGE_EDGE = 2576;

function prepareImageForExtraction(file) {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    // Any failure here falls back to the original bytes; the server validates
    // the type and reports a clear error if it can't be used.
    const fallback = async () => {
      URL.revokeObjectURL(url);
      resolve(await readImageFile(file));
    };

    img.onerror = fallback;
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        if (!dataUrl.startsWith('data:image/jpeg')) return fallback();
        resolve({
          base64: dataUrl.replace(/^data:[^;]+;base64,/, ''),
          mediaType: 'image/jpeg',
        });
      } catch (e) {
        fallback();
      }
    };
    img.src = url;
  });
}
