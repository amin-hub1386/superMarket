const BASE = '/api'
const TOKEN_KEY = 'platform_token'

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

let TOKEN = localStorage.getItem(TOKEN_KEY) || null

export function getToken() {
  return TOKEN
}

export function setToken(token) {
  TOKEN = token || null
  if (TOKEN) localStorage.setItem(TOKEN_KEY, TOKEN)
  else localStorage.removeItem(TOKEN_KEY)
}

async function request(path, options = {}) {
  const { method = 'GET', body, skipToken = false } = options
  const headers = { 'Content-Type': 'application/json' }
  if (TOKEN && !skipToken) headers['X-Auth-Token'] = TOKEN

  let res
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('ارتباط با سرور برقرار نشد. مطمئن شوید بک‌اند در حال اجراست.', 0)
  }

  let json = {}
  try {
    json = await res.json()
  } catch {
    // پاسخ غیر JSON (مثلاً خطای سرور خالی)
  }

  if (!res.ok || json.ok === false) {
    throw new ApiError(json.error || `خطای سرور (${res.status})`, res.status, json)
  }
  return json.data
}

export const api = {
  register: async (payload) => {
    const data = await request('/auth/register/', { method: 'POST', body: payload, skipToken: true })
    setToken(data.token)
    return data
  },

  registerCustomer: async (payload) => {
    const data = await request('/auth/register/customer/', {
      method: 'POST',
      body: payload,
      skipToken: true,
    })
    setToken(data.token)
    return data
  },

  login: async (username, password) => {
    const data = await request('/auth/login/', {
      method: 'POST',
      body: { username, password },
      skipToken: true,
    })
    setToken(data.token)
    return data
  },

  logout: async () => {
    try {
      await request('/auth/logout/', { method: 'POST' })
    } catch {
      // حتی اگر سرور پاسخ نداد، توکن محلی پاک می‌شود
    } finally {
      setToken(null)
    }
  },

  me: () => request('/auth/me/'),

  updateProfile: (payload) => request('/vendor/profile/', { method: 'PATCH', body: payload }),

  adminVendors: (status = '') =>
    request(`/admin/vendors/${status ? `?status=${encodeURIComponent(status)}` : ''}`),

  approveVendor: (id) => request(`/admin/vendors/${id}/approve/`, { method: 'POST', body: {} }),

  rejectVendor: (id, reason) =>
    request(`/admin/vendors/${id}/reject/`, { method: 'POST', body: { reason } }),

  stores: () => request('/stores/'),

  storeDetail: (id) => request(`/stores/${id}/`),

  categories: () => request('/catalog/categories/'),

  vendorProducts: () => request('/vendor/products/'),

  createProduct: (payload) => request('/vendor/products/', { method: 'POST', body: payload }),

  updateProduct: (id, payload) =>
    request(`/vendor/products/${id}/`, { method: 'PATCH', body: payload }),

  archiveProduct: (id) => request(`/vendor/products/${id}/`, { method: 'DELETE' }),

  adminCategories: () => request('/admin/categories/'),

  createCategory: (payload) =>
    request('/admin/categories/', { method: 'POST', body: payload }),

  updateCategory: (id, payload) =>
    request(`/admin/categories/${id}/`, { method: 'PATCH', body: payload }),

  myOrders: () => request('/orders/'),

  createOrder: (payload) => request('/orders/', { method: 'POST', body: payload }),

  orderDetail: (code) => request(`/orders/${encodeURIComponent(code)}/`),

  payOrder: (code) =>
    request(`/orders/${encodeURIComponent(code)}/pay/`, {
      method: 'POST',
      body: {},
    }),

  vendorSuborders: () => request('/vendor/suborders/'),

  suborderAction: (id, action) =>
    request(`/vendor/suborders/${id}/action/`, {
      method: 'POST',
      body: { action },
    }),
}
