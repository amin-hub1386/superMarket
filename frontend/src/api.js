const BASE = '/api'

export class ApiError extends Error {
  constructor(msg, status, payload) {
    super(msg)
    this.status = status
    this.payload = payload
  }
}

let TOKEN = localStorage.getItem('sm_token') || null

export function setToken(t) {
  TOKEN = t
  if (t) localStorage.setItem('sm_token', t)
  else localStorage.removeItem('sm_token')
}

export function getToken() { return TOKEN }

async function request(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (TOKEN && !opts.skipToken) headers['X-Auth-Token'] = TOKEN
  const res = await fetch(BASE + path, {
    ...opts, headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  let json = {}
  try { json = await res.json() } catch { /* empty */ }
  if (!res.ok || json.ok === false) {
    throw new ApiError(json.error || `خطای سرور (${res.status})`, res.status, json)
  }
  return json.data
}

export const api = {
  // ---------- احراز هویت ----------
  login: async (username, password) => {
    const d = await request('/auth/login/', {
      method: 'POST', body: { username, password }, skipToken: true })
    setToken(d.token)
    return d
  },
  logout: async () => { try { await request('/auth/logout/', { method: 'POST' }) } catch {} setToken(null) },
  me: () => request('/auth/me/'),
  changePassword: (oldPassword, newPassword) =>
    request('/auth/change-password/', { method: 'POST', body: { oldPassword, newPassword } }),

  // ---------- پایه ----------
  products: () => request('/products/'),
  createProduct: p => request('/products/', { method: 'POST', body: p }),
  updateProduct: (id, p) => request(`/products/${id}/`, { method: 'PATCH', body: p }),
  deleteProduct: id => request(`/products/${id}/?confirm=yes`, { method: 'DELETE' }),
  transactions: () => request('/transactions/'),
  createTransaction: (t, confirmDup) =>
    request('/transactions/', { method: 'POST', body: { ...t, confirmDup: !!confirmDup } }),
  deleteTransaction: id => request(`/transactions/${id}/?confirm=yes`, { method: 'DELETE' }),
  clearTransactions: () => request('/transactions/clear/?confirm=yes', { method: 'POST' }),
  stats: () => request('/stats/'),

  // ---------- حسابداری ----------
  accounts: () => request('/accounts/'),
  createAccount: a2 => request('/accounts/', { method: 'POST', body: a2 }),
  deleteAccount: id => request(`/accounts/${id}/`, { method: 'DELETE' }),
  parties: () => request('/parties/'),
  createParty: p2 => request('/parties/', { method: 'POST', body: p2 }),
  deleteParty: id => request(`/parties/${id}/`, { method: 'DELETE' }),
  reportPl: (from, to) => request(`/reports/pl/${from ? `?from=${from}` : ''}${to ? `${from ? '&' : '?'}to=${to}` : ''}`),
  reportMonthly: () => request('/reports/monthly/'),

  // ---------- خرید و تأمین ----------
  suppliers: () => request('/suppliers/'),
  createSupplier: s2 => request('/suppliers/', { method: 'POST', body: s2 }),
  deleteSupplier: id => request(`/suppliers/${id}/`, { method: 'DELETE' }),
  purchases: () => request('/purchases/'),
  createPurchase: p => request('/purchases/', { method: 'POST', body: p }),
  deletePurchase: id => request(`/purchases/${id}/`, { method: 'DELETE' }),
  wastes: () => request('/wastes/'),
  createWaste: w => request('/wastes/', { method: 'POST', body: w }),
  stockcounts: () => request('/stockcounts/'),
  createStockcount: c => request('/stockcounts/', { method: 'POST', body: c }),

  // ---------- کارکنان و داشبورد ----------
  employees: () => request('/employees/'),
  createEmployee: e => request('/employees/', { method: 'POST', body: e }),
  deleteEmployee: id => request(`/employees/${id}/`, { method: 'DELETE' }),
  salaries: () => request('/salaries/'),
  createSalary: s2 => request('/salaries/', { method: 'POST', body: s2 }),
  dashboard: () => request('/dashboard/'),

  // ---------- سیستم / حفاظت ----------
  backups: () => request('/backups/'),
  createBackup: reason => request('/backups/', { method: 'POST', body: { reason } }),
  autoBackup: () => request('/backups/auto/', { method: 'POST' }),
  backupsStatus: () => request('/backups/status/'),
  backupUrl: name => BASE + `/backups/${encodeURIComponent(name)}/download/`,
  audit: (limit = 200) => request(`/audit/?limit=${limit}`),
  integrityCheck: () => request('/integrity/check/'),
  validateBackup: snapshot =>
    request('/backup/import/?dryRun=true', { method: 'POST', body: snapshot }),
  importBackup: (snapshot, confirm) =>
    request(`/backup/import/${confirm ? '?confirm=true' : ''}`, { method: 'POST', body: snapshot }),
}

export const API_BASE = BASE