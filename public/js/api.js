const API = {
  async request(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch('/api' + path, opts);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Request failed');
    }
    return res.json();
  },

  // Suppliers
  getSuppliers:      ()      => API.request('GET',    '/suppliers'),
  createSupplier:    (data)  => API.request('POST',   '/suppliers', data),
  updateSupplier:    (id, d) => API.request('PUT',    `/suppliers/${id}`, d),
  deleteSupplier:    (id)    => API.request('DELETE', `/suppliers/${id}`),

  // Invoices
  getInvoices:       ()      => API.request('GET',    '/invoices'),
  getInvoice:        (id)    => API.request('GET',    `/invoices/${id}`),
  createInvoice:     (data)  => API.request('POST',   '/invoices', data),
  updateInvoice:     (id, d) => API.request('PUT',    `/invoices/${id}`, d),
  deleteInvoice:     (id)    => API.request('DELETE', `/invoices/${id}`),
  // Returns a draft for review. Saves nothing.
  extractInvoice:    (b64, mediaType) =>
                        API.request('POST', '/invoices/extract',
                                    { image_base64: b64, media_type: mediaType }),

  // Inventory
  getInventory:      ()      => API.request('GET',    '/inventory'),
  createItem:        (data)  => API.request('POST',   '/inventory', data),
  updateItem:        (id, d) => API.request('PUT',    `/inventory/${id}`, d),
  deleteItem:        (id)    => API.request('DELETE', `/inventory/${id}`),

  // Stock ledger — the only way stock levels change
  getMovements:      (itemId) =>
                        API.request('GET', '/stock/movements' + (itemId ? `?item_id=${itemId}` : '')),
  createMovement:    (data)  => API.request('POST',   '/stock/movements', data),

  // Prices
  getPriceChanges:   (threshold = 0) =>
                        API.request('GET', `/prices/changes?threshold=${threshold}`),
  getPriceHistory:   (itemId) => API.request('GET', `/prices/history/${itemId}`),

  // Recipes
  getRecipes:        ()      => API.request('GET',    '/recipes'),
  createRecipe:      (data)  => API.request('POST',   '/recipes', data),
  updateRecipe:      (id, d) => API.request('PUT',    `/recipes/${id}`, d),
  deleteRecipe:      (id)    => API.request('DELETE', `/recipes/${id}`),
};
