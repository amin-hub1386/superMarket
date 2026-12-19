import { useEffect, useState } from 'react';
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
  ['finance', '💰 مالی'],
  ['inventory', '📦 انبار'],
  ['purchases', '🛒 خرید'],
  ['reports', '📊 گزارش'],
  ['employees', '👥 کارکنان'],
  ['system', '⚙️ سیستم'],
];

export default function App() {
  // authed: null=در حال بررسی | false=فرم ورود | 'ok'=برنامه
  const [authed, setAuthed] = useState(null)
  const [operator, setOperator] = useState(null)
  const [page, setPage] = useState('finance')

  useEffect(() => {
    if (!getToken()) { setAuthed(false); return }
    api.me()
      .then(d => { setOperator(d.operator); setAuthed('ok') })
      .catch(e => {
        if (e instanceof ApiError && e.status === 401) setAuthed(false)
        else { toast(e.message); setAuthed(false) }
      })
  }, [])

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
  }

  if (authed === null) return <div className="loading">در حال بررسی نشست…</div>

  return (
    <>
      {!authed ? <Login onLogin={handleLogin} /> : (
        <>
          <nav className="tabs">
            {PAGES.map(([id, label]) => (
              <button type="button" key={id} className={page === id ? 'active' : ''}
                onClick={() => setPage(id)}>{label}</button>
            ))}
          </nav>
          <div className="topbar-user">
            <span className="topbar-hello">👤 {operator?.displayName || ''}</span>
            <button type="button" className="danger-btn" onClick={handleLogout}>خروج</button>
          </div>
          {page === 'finance' ? <Finance /> : page === 'inventory' ? <Inventory /> :
           page === 'purchases' ? <Purchases /> : page === 'reports' ? <Reports /> :
           page === 'employees' ? <Employees /> : <System operator={operator} />}
        </>
      )}
      <Toast />
    </>
  );
}