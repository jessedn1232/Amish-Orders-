async function request(url, { method = 'GET', body } = {}) {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text.slice(0, 240) };
    }
  }
  if (!response.ok) {
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  catalog: () => request('/api/catalog'),
  saveCatalog: (item) => request(item.id ? `/api/catalog/${item.id}` : '/api/catalog', {
    method: item.id ? 'PUT' : 'POST',
    body: item,
  }),
  archiveCatalog: (id) => request(`/api/catalog/${id}`, { method: 'DELETE' }),
  restoreCatalog: (id) => request(`/api/catalog/${id}/restore`, { method: 'POST' }),
  settings: () => request('/api/settings'),
  saveSettings: (body) => request('/api/settings', { method: 'PUT', body }),
  orders: (params = {}) => {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.q) query.set('q', params.q);
    const suffix = query.toString();
    return request(`/api/orders${suffix ? `?${suffix}` : ''}`);
  },
  order: (id) => request(`/api/orders/${id}`),
  createOrder: (body) => request('/api/orders', { method: 'POST', body }),
  updateOrder: (id, body) => request(`/api/orders/${id}`, { method: 'PUT', body }),
  setStatus: (id, status) => request(`/api/orders/${id}/status`, { method: 'PATCH', body: { status } }),
  duplicate: (id) => request(`/api/orders/${id}/duplicate`, { method: 'POST' }),
  removeOrder: (id) => request(`/api/orders/${id}`, { method: 'DELETE' }),
  markSent: (ids) => request('/api/orders/mark-sent', { method: 'POST', body: { ids } }),
  emailPreview: (ids) => request('/api/email-preview', { method: 'POST', body: { ids } }),
  async csv(ids) {
    const response = await fetch(`/api/export.csv?ids=${ids.join(',')}`);
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Could not build the spreadsheet.');
    }
    const blob = await response.blob();
    const match = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '');
    return { blob, filename: match?.[1] || 'amish-orders.csv' };
  },
};

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}
