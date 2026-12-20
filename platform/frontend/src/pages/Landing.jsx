import { useEffect, useState } from 'react'
import { api } from '../api.js'
import StoreCard from '../components/StoreCard.jsx'

const FEATURES = [
  {
    icon: '🏪',
    title: 'فروشگاه‌های مواد غذایی',
    text: 'تمرکز MVP روی سوپرمارکت‌ها و خرده‌فروشی‌های مواد غذایی؛ نزدیک‌ترین فروشگاه‌ها در یک پلتفرم.',
  },
  {
    icon: '🧺',
    title: 'سبد چندفروشگاهی',
    text: 'مشتری با حساب کاربری خود از چند فروشگاه خرید می‌کند و روش پرداخت هر بخش را جداگانه انتخاب می‌کند.',
  },
  {
    icon: '🛵',
    title: 'ارسال با اسنپ یا تحویل حضوری',
    text: 'فروشنده سفارش را آماده می‌کند؛ مشتری یا با پیک اسنپ تحویل می‌گیرد یا حضوری در فروشگاه پرداخت و دریافت می‌کند.',
  },
  {
    icon: '📊',
    title: 'پنل فروشنده',
    text: 'ثبت‌نام، تأیید توسط مدیر پلتفرم و مدیریت اطلاعات فروشگاه؛ شروع ساده برای هر فروشنده.',
  },
]

export default function Landing({ session, navigate }) {
  const [stores, setStores] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api.stores()
      .then((data) => { if (alive) setStores(data.stores || []) })
      .catch((err) => { if (alive) setError(err.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const vendor = session?.vendor
  const staff = session?.user?.isStaff

  return (
    <div>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="hero-kicker">پلتفرم چندفروشندگی · نسخه MVP</span>
            <h1>
              خرید روزانه از فروشگاه‌های محله،
              <span className="hero-highlight"> در یک تجربه یکپارچه</span>
            </h1>
            <p>
              مارکت‌پلیسی برای اتصال مشتریان به سوپرمارکت‌ها و فروشگاه‌های مواد غذایی مستقل:
              خرید با حساب کاربری از چند فروشگاه، ارسال با اسنپ یا تحویل حضوری، و پنل ساده برای فروشندگان.
            </p>

            <div className="hero-actions">
              {!session && (
                <>
                  <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('register-customer')}>
                    ثبت‌نام مشتری
                  </button>
                  <button type="button" className="btn btn-outline-light btn-lg" onClick={() => navigate('register')}>
                    ثبت‌نام فروشگاه
                  </button>
                  <button type="button" className="btn btn-outline-light btn-lg" onClick={() => navigate('login')}>
                    ورود به حساب
                  </button>
                </>
              )}
              {session && staff && (
                <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('admin')}>
                  ورود به پنل مدیریت
                </button>
              )}
              {session && vendor && (
                <button type="button" className="btn btn-primary btn-lg" onClick={() => navigate('vendor')}>
                  ورود به پنل فروشنده
                </button>
              )}
              {session && !staff && !vendor && (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    onClick={() => {
                      const el = document.getElementById('stores')
                      if (el) el.scrollIntoView({ behavior: 'smooth' })
                    }}
                  >
                    مشاهده فروشگاه‌ها
                  </button>
                  <button type="button" className="btn btn-outline-light btn-lg" onClick={() => navigate('orders')}>
                    سفارش‌های من
                  </button>
                </>
              )}
            </div>

            <div className="hero-points">
              <span>✓ خرید با حساب کاربری مشتری</span>
              <span>✓ ارسال با اسنپ یا تحویل حضوری</span>
              <span>✓ تمرکز بر سوپرمارکت‌های ایرانی</span>
            </div>
          </div>

          <aside className="hero-card" aria-label="خلاصه وضعیت فروشگاه‌ها">
            <div className="hero-card-top">
              <span className="pulse-dot" aria-hidden="true" />
              <span>فروشگاه‌های فعال پلتفرم</span>
            </div>
            <strong className="hero-number">{loading ? '…' : stores.length}</strong>
            <p>
              فروشگاه پس از بررسی مدیر پلتفرم تأیید می‌شود و در این بخش برای مشتریان نمایش داده خواهد شد.
            </p>
            <div className="hero-card-mini">
              <div>
                <b>۱</b>
                <span>ثبت‌نام فروشنده</span>
              </div>
              <div>
                <b>۲</b>
                <span>بررسی ادمین</span>
              </div>
              <div>
                <b>۳</b>
                <span>نمایش فروشگاه</span>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">چرا این پلتفرم؟</span>
              <h2>ساخته‌شده برای نیاز روزمره خرید مواد غذایی</h2>
            </div>
          </div>

          <div className="feature-grid">
            {FEATURES.map((item) => (
              <article className="feature-card" key={item.title}>
                <span className="feature-icon" aria-hidden="true">{item.icon}</span>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section-soft" id="stores">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">فروشگاه‌ها</span>
              <h2>فروشگاه‌های تأییدشده</h2>
              <p className="section-sub">فقط فروشگاه‌هایی که مدیر پلتفرم تأیید کرده باشد اینجا نمایش داده می‌شوند.</p>
            </div>
          </div>

          {loading && <div className="empty-state">در حال دریافت فروشگاه‌ها…</div>}
          {!loading && error && <div className="alert alert-error">⛔ {error}</div>}
          {!loading && !error && stores.length === 0 && (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true">🏬</span>
              <h3>هنوز فروشگاه تأییدشده‌ای ثبت نشده</h3>
              <p>اولین فروشنده می‌تواند ثبت‌نام کند و پس از تأیید مدیر، فروشگاهش همین‌جا نمایش داده می‌شود.</p>
              {!session && (
                <button type="button" className="btn btn-primary" onClick={() => navigate('register-customer')}>
                  ثبت‌نام مشتری
                </button>
              )}
            </div>
          )}

          {!loading && !error && stores.length > 0 && (
            <div className="store-grid">
              {stores.map((store) => (
                <StoreCard
                  key={store.id}
                  store={store}
                  onOpen={() => navigate(`store/${store.id}`)}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
