import { useEffect, useState } from 'react';
import Pos from './pages/Pos.jsx';
import Finance from './pages/Finance.jsx';
import Inventory from './pages/Inventory.jsx';
import Purchases from './pages/Purchases.jsx';
import Reports from './pages/Reports.jsx';
import Employees from './pages/Employees.jsx';
import System from './pages/System.jsx';
import Login from './pages/Login.jsx';
import Toast from './components/Toast.jsx';
import { api, ApiError, getToken, setToken } from './api.js';
import { toast } from './components/Toast.jsx';

const PAGES = [
  { id: 'pos', icon: '🧾', label: 'صندوق فروش', Component: Pos },
  { id: 'finance', icon: '💰', label: 'مالی', Component: Finance },
  { id: 'inventory', icon: '📦', label: 'انبار', Component: Inventory },
  { id: 'purchases', icon: '🛒', label: 'خرید', Component: Purchases },
  { id: 'reports', icon: '📊', label: 'گزارش', Component: Reports },
  { id: 'employees', icon: '👥', label: 'کارکنان', Component: Employees },
  { id: 'system', icon: '⚙️', label: 'سیستم', Component: System },
];
const PAGE_IDS = PAGES.map(p => p.id);
const DEFAULT_PAGE = PAGES[0].id;

// خواندن تب فعال از hash آدرس؛ هر مقدار ناشناس به تب پیش‌فرض برمی‌گردد
function pageFromHash() {
  const id = window.location.hash.replace(/^#\/?/, '');
  return PAGE_IDS.includes(id) ? id : DEFAULT_PAGE;
}

function normalizeHash(pageId) {
  const target = `#/${pageId}`;
  if (window.location.hash !== target) {
    window.history.replaceState(null, '', target);
  }
}

export default function App() {
  // authed: null=در حال بررسی | false=فرم ورود | 'ok'=برنامه
  const [authed, setAuthed] = useState(null)
  const [operator, setOperator] = useState(null)
  const [page, setPage] = useState(pageFromHash)
  // تب‌های بازشده یک‌بار mount می‌شوند و با جابه‌جایی فقط مخفی می‌شوند تا state حفظ شود
  const [mounted, setMounted] = useState(() => new Set([pageFromHash()]))

  useEffect(() => {
    if (!getToken()) { setAuthed(false); return }
    api.me()
      .then(d => { setOperator(d.operator); setAuthed('ok') })
      .catch(e => {
        if (e instanceof ApiError && e.status === 401) setAuthed(false)
        else { toast(e.message); setAuthed(false) }
      })
  }, [])

  // همگام‌سازی تب فعال با hash آدرس (پشتیبانی از رفرش، Back/Forward و لینک مستقیم)
  useEffect(() => {
    normalizeHash(pageFromHash())
    function onHashChange() {
      const next = pageFromHash()
      normalizeHash(next)
      setPage(next)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    setMounted(prev => (prev.has(page) ? prev : new Set(prev).add(page)))
  }, [page])

  function selectPage(id) {
    if (!PAGE_IDS.includes(id)) return
    if (window.location.hash !== `#/${id}`) window.location.hash = `/${id}`
    setPage(id)
  }

  function handleTabKeys(e, id) {
    const idx = PAGE_IDS.indexOf(id)
    let next = null
    // در چیدمان RTL، تب بعدی سمت چپ است
    if (e.key === 'ArrowLeft') next = PAGE_IDS[(idx + 1) % PAGE_IDS.length]
    else if (e.key === 'ArrowRight') next = PAGE_IDS[(idx - 1 + PAGE_IDS.length) % PAGE_IDS.length]
    else if (e.key === 'Home') next = PAGE_IDS[0]
    else if (e.key === 'End') next = PAGE_IDS[PAGE_IDS.length - 1]
    if (!next) return
    e.preventDefault()
    selectPage(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  function handleLogin(d) {
    setOperator(d.operator)
    setAuthed('ok')
    toast(`👋 خوش آمدید، ${d.operator.displayName}`)
  }

  async function handleLogout() {
    if (!confirm('از حساب خارج می‌شوید؟')) return
    await api.logout()
    setOperator(null)
    setAuthed(false)
    selectPage(DEFAULT_PAGE)
  }

  if (authed === null) return <div className="loading">در حال بررسی نشست…</div>

  return (
    <>
      {!authed ? <Login onLogin={handleLogin} /> : (
        <>
          <nav className="tabs" role="tablist" aria-label="منوی اصلی">
            {PAGES.map(({ id, icon, label }) => {
              const active = page === id
              return (
                <button
                  type="button"
                  key={id}
                  id={`tab-${id}`}
                  role="tab"
                  className={active ? 'active' : ''}
                  aria-selected={active}
                  aria-controls={`panel-${id}`}
                  tabIndex={active ? 0 : -1}
                  onClick={() => selectPage(id)}
                  onKeyDown={e => handleTabKeys(e, id)}
                >
                  <span aria-hidden="true">{icon}</span>{' '}
                  <span>{label}</span>
                </button>
              )
            })}
          </nav>
          <div className="topbar-user">
            <span className="topbar-hello">👤 {operator?.displayName || ''}</span>
            <button type="button" className="danger-btn" onClick={handleLogout}>خروج</button>
          </div>
          {PAGES.map(({ id, Component }) => {
            if (!mounted.has(id)) return null
            return (
              <div
                key={id}
                id={`panel-${id}`}
                role="tabpanel"
                aria-labelledby={`tab-${id}`}
                hidden={page !== id}
              >
                <Component operator={operator} />
              </div>
            )
          })}
        </>
      )}
      <Toast />
    </>
  );
}
