import { useCart } from '../cart.js'

export default function Header({ session, route, navigate, onLogout }) {
  const staff = session?.user?.isStaff
  const vendor = session?.vendor
  const roleLabel = staff ? 'مدیر' : vendor ? 'فروشنده' : 'مشتری'
  const cart = useCart()
  const linkClass = (name) => `nav-link${route === name ? ' active' : ''}`

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="brand" onClick={() => navigate('home')} aria-label="صفحه اصلی">
          <span className="brand-logo" aria-hidden="true">🛒</span>
          <span className="brand-text">
            <strong>مارکت‌پلیس سوپرمارکت</strong>
            <small>خرید از فروشگاه‌های محله، یک‌جا</small>
          </span>
        </button>

        <nav className="nav" aria-label="منوی اصلی">
          <button type="button" className={linkClass('home')} onClick={() => navigate('home')}>
            خانه
          </button>

          <button type="button" className={linkClass('cart')} onClick={() => navigate('cart')}>
            🛒 سبد خرید
            {cart.length > 0 && (
              <span className="cart-badge">{cart.length.toLocaleString('fa-IR')}</span>
            )}
          </button>

          <button type="button" className={linkClass('orders')} onClick={() => navigate('orders')}>
            سفارش‌ها
          </button>

          {session && staff && (
            <button type="button" className={linkClass('admin')} onClick={() => navigate('admin')}>
              پنل مدیریت
            </button>
          )}

          {session && vendor && (
            <button type="button" className={linkClass('vendor')} onClick={() => navigate('vendor')}>
              پنل فروشنده
            </button>
          )}

          {!session && (
            <>
              <button type="button" className={linkClass('login')} onClick={() => navigate('login')}>
                ورود
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate('register-customer')}
              >
                ثبت‌نام مشتری
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => navigate('register')}
              >
                ثبت‌نام فروشگاه
              </button>
            </>
          )}

          {session && (
            <>
              <span className="nav-user" title="کاربر واردشده">
                {roleLabel} · {session.user.username}
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
                خروج
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}
