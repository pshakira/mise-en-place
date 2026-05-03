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
  createInvoice:     (data)  => API.request('POST',   '/invoices', data),
  updateInvoice:     (id, d) => API.request('PUT',    `/invoices/${id}`, d),
  deleteInvoice:     (id)    => API.request('DELETE', `/invoices/${id}`),

  // Inventory
  getInventory:      ()      => API.request('GET',    '/inventory'),
  createItem:        (data)  => API.request('POST',   '/inventory', data),
  updateItem:        (id, d) => API.request('PUT',    `/inventory/${id}`, d),
  updateStock:       (id, s) => API.request('PATCH',  `/inventory/${id}/stock`, { stock: s }),
  deleteItem:        (id)    => API.request('DELETE', `/inventory/${id}`),

  // Recipes
  getRecipes:        ()      => API.request('GET',    '/recipes'),
  createRecipe:      (data)  => API.request('POST',   '/recipes', data),
  updateRecipe:      (id, d) => API.request('PUT',    `/recipes/${id}`, d),
  deleteRecipe:      (id)    => API.request('DELETE', `/recipes/${id}`),
};
