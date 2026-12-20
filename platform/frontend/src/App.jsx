import { useEffect, useState } from 'react'
import { api, ApiError, getToken, setToken } from './api.js'
import Header from './components/Header.jsx'
import Landing from './pages/Landing.jsx'
import Register from './pages/Register.jsx'
import Login from './pages/Login.jsx'
import VendorDashboard from './pages/VendorDashboard.jsx'
import AdminDashboard from './pages/AdminDashboard.jsx'
import StorePage from './pages/StorePage.jsx'
import CartPage from './pages/CartPage.jsx'
import CheckoutPage from './pages/CheckoutPage.jsx'
import OrdersPage from './pages/OrdersPage.jsx'
import OrderPage from './pages/OrderPage.jsx'
import CustomerRegister from './pages/CustomerRegister.jsx'

const ROUTES = [
  'home', 'login', 'register', 'register-customer', 'vendor', 'admin', 'cart', 'checkout', 'orders',
]
const ALLOWED_NEXT_ROUTES = ['checkout', 'cart', 'orders']

function nextRouteFromHash() {
  const query = window.location.hash.split('?')[1] || ''
  const next = new URLSearchParams(query).get('next') || ''
  return ALLOWED_NEXT_ROUTES.includes(next) ? next : ''
}

function homeRouteFor(session) {
  if (session?.user?.isStaff) return 'admin'
  if (session?.vendor) return 'vendor'
  return 'home'
}

function routeFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  const path = raw.split('?')[0]
  if (path.startsWith('store/') && path.length > 6) return 'store'
  if (path.startsWith('order/') && path.length > 6) return 'order'
  return ROUTES.includes(path) ? path : 'home'
}

function storeIdFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  const path = raw.split('?')[0]
  return path.startsWith('store/') ? decodeURIComponent(path.slice(6)) : ''
}

function orderCodeFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').trim()
  const path = raw.split('?')[0]
  return path.startsWith('order/') ? decodeURIComponent(path.slice(6)) : ''
}

function navigate(route) {
  const hash = route === 'home' ? '#/' : `#/${route}`
  if (window.location.hash !== hash) {
    window.location.hash = hash
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

function AccessDenied({ navigate }) {
  return (
    <div className="page">
      <div className="container">
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">🔒</span>
          <h3>دسترسی به این بخش مجاز نیست</h3>
          <p>این صفحه فقط برای نقش مربوطه در دسترس است.</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
            بازگشت به صفحه اصلی
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [route, setRoute] = useState(routeFromHash)
  const [storeId, setStoreId] = useState(storeIdFromHash)
  const [orderCode, setOrderCode] = useState(orderCodeFromHash)
  const [session, setSession] = useState(null)

  useEffect(() => {
    function onHashChange() {
      setRoute(routeFromHash())
      setStoreId(storeIdFromHash())
      setOrderCode(orderCodeFromHash())
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    if (!getToken()) {
      setSession(false)
      return
    }
    api.me()
      .then((data) => setSession(data))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) setToken(null)
        setSession(false)
      })
  }, [])

  useEffect(() => {
    if (!session || !session.user) return
    const authRoutes = ['login', 'register', 'register-customer']
    if (authRoutes.includes(route)) {
      const isCustomer = !session.user.isStaff && !session.vendor
      const next = isCustomer ? nextRouteFromHash() : ''
      navigate(next || homeRouteFor(session))
    }
  }, [session, route])

  function handleAuthed(data) {
    setSession({ user: data.user, vendor: data.vendor || null, customer: data.customer || null })
  }

  async function handleLogout() {
    if (!window.confirm('از حساب خارج می‌شوید؟')) return
    await api.logout()
    setSession(false)
    navigate('home')
  }

  if (session === null) {
    return <div className="loading-page">در حال بررسی نشست…</div>
  }

  let page
  if (route === 'login') {
    page = <Login onAuthed={handleAuthed} navigate={navigate} />
  } else if (route === 'register') {
    page = <Register onAuthed={handleAuthed} navigate={navigate} />
  } else if (route === 'register-customer') {
    page = <CustomerRegister onAuthed={handleAuthed} navigate={navigate} />
  } else if (route === 'store') {
    page = <StorePage storeId={storeId} navigate={navigate} />
  } else if (route === 'cart') {
    page = <CartPage navigate={navigate} />
  } else if (route === 'checkout') {
    page = <CheckoutPage session={session} navigate={navigate} />
  } else if (route === 'orders') {
    page = <OrdersPage session={session} navigate={navigate} />
  } else if (route === 'order') {
    page = <OrderPage code={orderCode} session={session} navigate={navigate} />
  } else if (route === 'admin') {
    if (!session) page = <Login onAuthed={handleAuthed} navigate={navigate} />
    else if (!session.user.isStaff) page = <AccessDenied navigate={navigate} />
    else page = <AdminDashboard session={session} onLogout={handleLogout} />
  } else if (route === 'vendor') {
    if (!session) {
      page = <Login onAuthed={handleAuthed} navigate={navigate} />
    } else if (!session.vendor) {
      page = <AccessDenied navigate={navigate} />
    } else {
      page = (
        <VendorDashboard
          session={session}
          onSessionChange={setSession}
          onLogout={handleLogout}
        />
      )
    }
  } else {
    page = <Landing session={session} navigate={navigate} />
  }

  return (
    <div className="app-shell">
      <Header
        session={session}
        route={route === 'store' ? 'home' : route === 'order' ? 'orders' : route}
        navigate={navigate}
        onLogout={handleLogout}
      />
      <main>{page}</main>
      <footer className="footer">
        <div className="container footer-inner">
          <div>
            <strong>مارکت‌پلیس سوپرمارکت</strong>
            <p>پلتفرم چندفروشندگی برای فروشگاه‌های مواد غذایی · نسخه MVP</p>
          </div>
          <span className="footer-note">برش سوم: حساب مشتری، سبد چندفروشگاهی، سفارش و اتصال ارسال به اسنپ</span>
        </div>
      </footer>
    </div>
  )
}
