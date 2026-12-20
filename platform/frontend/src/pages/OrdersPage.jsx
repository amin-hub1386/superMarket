import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { formatDate, formatToman } from '../utils.js'
import { orderStatusClass } from './OrderPage.jsx'

export default function OrdersPage({ session, navigate }) {
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!session) return
    setLoading(true)
    setError('')
    try {
      const data = await api.myOrders()
      setOrders(data.orders || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [session])

  useEffect(() => {
    if (session) load()
  }, [session, load])

  if (!session) {
    return (
      <div className="page">
        <div className="container">
          <div className="page-head">
            <div>
              <span className="eyebrow">سفارش‌های من</span>
              <h1>پیگیری سفارش‌ها</h1>
            </div>
          </div>
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🔐</span>
            <h3>برای مشاهده سفارش‌ها وارد حساب کاربری خود شوید</h3>
            <p>
              خرید و پیگیری سفارش فقط با حساب کاربری امکان‌پذیر است؛ سفارش‌های هر حساب فقط برای همان
              حساب نمایش داده می‌شوند.
            </p>
            <div className="empty-actions">
              <button type="button" className="btn btn-primary" onClick={() => navigate('login?next=orders')}>
                ورود به حساب
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => navigate('register-customer?next=orders')}
              >
                ثبت‌نام مشتری
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">سفارش‌های من</span>
            <h1>سفارش‌های حساب {session.user.username}</h1>
            <p>
              همه سفارش‌های ثبت‌شده با این حساب کاربری، وضعیت هر سفارش فرعی و کد پیگیری ارسال با اسنپ در این بخش نمایش داده می‌شود.
            </p>
          </div>
          <div className="page-head-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={loading}
              onClick={load}
            >
              {loading ? 'در حال به‌روزرسانی…' : '🔄 به‌روزرسانی'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('home')}>
              مشاهده فروشگاه‌ها
            </button>
          </div>
        </div>

        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}

        {loading && orders.length === 0 && <div className="empty-state">در حال دریافت سفارش‌ها…</div>}

        {!loading && !error && orders.length === 0 && (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🧾</span>
            <h3>هنوز سفارشی ثبت نکرده‌اید</h3>
            <p>از فروشگاه‌های تأییدشده محصول انتخاب کنید و پس از ورود به حساب، سفارش خود را ثبت کنید.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
              مشاهده فروشگاه‌ها
            </button>
          </div>
        )}

        {orders.length > 0 && (
          <div className="account-order-list">
            {orders.map((order) => (
              <article className="card account-order-card" key={order.id}>
                <div className="account-order-head">
                  <div>
                    <span className="eyebrow">
                      کد پیگیری <span dir="ltr" className="tracking-code">{order.code}</span>
                    </span>
                    <h2>{formatToman(order.total)}</h2>
                    <p className="muted-text">
                      ثبت‌شده: {formatDate(order.createdAt)} · {order.storeCount.toLocaleString('fa-IR')} فروشگاه
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`order/${order.code}`)}
                  >
                    مشاهده جزئیات و پرداخت
                  </button>
                </div>

                <div className="account-order-subs">
                  {order.suborders.map((sub) => (
                    <div className="account-order-sub-row" key={sub.id}>
                      <div className="account-order-sub-main">
                        <strong>🏪 {sub.storeName}</strong>
                        <span className="muted-text">
                          {sub.fulfillmentLabel} · {sub.paymentMethodLabel}
                          {sub.snappTrackingCode ? ` · کد اسنپ: ${sub.snappTrackingCode}` : ''}
                        </span>
                      </div>
                      <div className="account-order-sub-side">
                        <span className={`badge ${orderStatusClass(sub.status)}`}>{sub.statusLabel}</span>
                        <strong>{formatToman(sub.itemsTotal)}</strong>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
