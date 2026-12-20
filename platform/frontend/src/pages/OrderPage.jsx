import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.js'
import { formatDate, formatQty, formatToman } from '../utils.js'

export function orderStatusClass(status) {
  if (status === 'awaiting_payment') return 'badge-pending'
  if (status === 'new') return 'badge-new'
  if (status === 'preparing') return 'badge-preparing'
  if (status === 'ready') return 'badge-ready'
  if (status === 'completed') return 'badge-approved'
  if (status === 'cancelled') return 'badge-rejected'
  if (status === 'expired') return 'badge-archived'
  return 'badge-archived'
}

export default function OrderPage({ code, session, navigate }) {
  const normalizedCode = String(code || '').trim().toUpperCase()
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [paying, setPaying] = useState(false)

  const fetchOrder = useCallback(async () => {
    if (!normalizedCode || !session) return
    setLoading(true)
    setError('')
    try {
      const data = await api.orderDetail(normalizedCode)
      setOrder(data)
    } catch (err) {
      setOrder(null)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [normalizedCode, session])

  useEffect(() => {
    setOrder(null)
    setError('')
    setNotice('')
    if (session && normalizedCode) fetchOrder()
  }, [normalizedCode, session, fetchOrder])

  async function payOnline() {
    setPaying(true)
    setError('')
    setNotice('')
    try {
      const updated = await api.payOrder(normalizedCode)
      setOrder(updated)
      setNotice('پرداخت آنلاین آزمایشی با موفقیت انجام شد. سفارش برای آماده‌سازی به فروشنده ارسال شد.')
    } catch (err) {
      setError(err.message)
      await fetchOrder()
    } finally {
      setPaying(false)
    }
  }

  if (!session) {
    return (
      <div className="page">
        <div className="container">
          <div className="page-head">
            <div>
              <span className="eyebrow">پیگیری سفارش</span>
              <h1>مشاهده سفارش</h1>
            </div>
          </div>
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🔐</span>
            <h3>برای مشاهده سفارش وارد حساب کاربری خود شوید</h3>
            <p>سفارش‌ها به حساب کاربری خریدار متصل هستند و فقط با ورود به همان حساب قابل مشاهده‌اند.</p>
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

  const hasDelivery = order?.suborders?.some((sub) => sub.fulfillment === 'delivery')
  const hasSnapp = order?.suborders?.some((sub) => sub.snappTrackingCode)

  return (
    <div className="page">
      <div className="container">
        <div className="store-topline">
          <button type="button" className="back-link" onClick={() => navigate('orders')}>
            → سفارش‌های من
          </button>
        </div>

        <div className="page-head">
          <div>
            <span className="eyebrow">پیگیری سفارش</span>
            <h1>
              سفارش <span dir="ltr" className="tracking-code">{normalizedCode || '—'}</span>
            </h1>
            <p>جزئیات سفارش‌های فرعی هر فروشگاه، وضعیت پرداخت و پیگیری ارسال با اسنپ در این صفحه نمایش داده می‌شود.</p>
          </div>
          {order && (
            <div className="page-head-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={loading}
                onClick={fetchOrder}
              >
                {loading ? 'در حال به‌روزرسانی…' : '🔄 به‌روزرسانی وضعیت'}
              </button>
            </div>
          )}
        </div>

        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
        {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

        {loading && !order && <div className="empty-state">در حال دریافت سفارش…</div>}

        {!loading && !order && !error && (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🧾</span>
            <h3>سفارشی برای نمایش وجود ندارد</h3>
            <p>کد سفارش نامعتبر است یا به حساب شما تعلق ندارد.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('orders')}>
              مشاهده سفارش‌های من
            </button>
          </div>
        )}

        {order && (
          <div className="order-layout">
            <div className="order-main">
              {order.onlinePayable > 0 && (
                <section className="card pay-card">
                  <div>
                    <span className="eyebrow">پرداخت آنلاین</span>
                    <h2>{formatToman(order.onlinePayable)}</h2>
                    <p>
                      این مبلغ مربوط به سفارش‌های فرعی با روش پرداخت آنلاین است. پرداخت در این نسخه آزمایشی است و به درگاه واقعی متصل نمی‌شود.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={paying}
                    onClick={payOnline}
                  >
                    {paying ? 'در حال پرداخت…' : '💳 پرداخت آنلاین آزمایشی'}
                  </button>
                </section>
              )}

              {order.onlinePayable === 0 && order.posPayable > 0 && (
                <div className="alert alert-warning">
                  مبلغ <strong>{formatToman(order.posPayable)}</strong> در فروشگاه با کارتخوان (POS) پرداخت می‌شود.
                  موجودی این اقلام تا ۲۴ ساعت رزرو شده است؛ در صورت عدم پرداخت، سفارش فرعی خودکار لغو و موجودی آزاد می‌شود.
                </div>
              )}

              {order.suborders.map((sub) => (
                <article className="card order-sub-card" key={sub.id}>
                  <div className="order-sub-head">
                    <div>
                      <span className="eyebrow">سفارش فرعی فروشگاه</span>
                      <h2>🏪 {sub.storeName}</h2>
                      <p className="muted-text">
                        ثبت‌شده: {formatDate(sub.createdAt)}
                      </p>
                    </div>
                    <span className={`badge ${orderStatusClass(sub.status)}`}>{sub.statusLabel}</span>
                  </div>

                  <div className="order-meta-grid">
                    <div>
                      <span className="muted-text">روش تحویل</span>
                      <b>{sub.fulfillmentLabel}</b>
                    </div>
                    <div>
                      <span className="muted-text">روش پرداخت</span>
                      <b>{sub.paymentMethodLabel}</b>
                    </div>
                    <div>
                      <span className="muted-text">وضعیت پرداخت</span>
                      <b>{sub.paymentStatusLabel}</b>
                    </div>
                    <div>
                      <span className="muted-text">مبلغ این فروشگاه</span>
                      <b>{formatToman(sub.itemsTotal)}</b>
                    </div>
                  </div>

                  {sub.paymentStatus === 'unpaid' && sub.holdExpiresAt && (
                    <div className="order-hold-note">
                      ⏳ مهلت پرداخت و رزرو موجودی تا: <b>{formatDate(sub.holdExpiresAt)}</b>
                      {sub.paymentMethod === 'pos' && ' — پرداخت با کارتخوان در فروشگاه'}
                    </div>
                  )}

                  {sub.fulfillment === 'delivery' && (
                    <div className="snapp-info">
                      <div>
                        <span className="eyebrow">ارسال با اسنپ</span>
                        <b>{sub.snappTrackingCode ? `کد پیگیری پیک اسنپ: ${sub.snappTrackingCode}` : 'در انتظار درخواست پیک توسط فروشنده'}</b>
                      </div>
                      {sub.snappTrackingCode && (
                        <span className="badge badge-new">{sub.snappStatusLabel}</span>
                      )}
                    </div>
                  )}

                  <div className="order-items">
                    {sub.items.map((item) => (
                      <div className="order-item-row" key={item.id}>
                        <span className="order-item-name">{item.productName}</span>
                        <span className="muted-text">
                          {formatQty(item.quantity)} {item.unit} × {formatToman(item.unitPrice)}
                        </span>
                        <strong>{formatToman(item.lineTotal)}</strong>
                      </div>
                    ))}
                  </div>

                  <div className="order-sub-foot">
                    {sub.fulfillment === 'pickup' ? (
                      <span>📍 تحویل حضوری: {sub.storeCity}، {sub.storeAddress} · 📞 <span dir="ltr">{sub.storePhone}</span></span>
                    ) : (
                      <span>🛵 ارسال با پیک اسنپ به نشانی ثبت‌شده؛ کرایه حمل توسط اسنپ محاسبه می‌شود و در مبلغ کالاها لحاظ نمی‌شود.</span>
                    )}
                    <strong>جمع کالاها: {formatToman(sub.itemsTotal)}</strong>
                  </div>
                </article>
              ))}
            </div>

            <aside className="cart-summary">
              <div className="card cart-summary-card order-summary-card">
                <h2>خلاصه سفارش</h2>
                <div className="summary-row">
                  <span>کد پیگیری</span>
                  <strong dir="ltr" className="tracking-code">{order.code}</strong>
                </div>
                <div className="summary-row">
                  <span>زمان ثبت</span>
                  <span>{formatDate(order.createdAt)}</span>
                </div>
                <div className="summary-row">
                  <span>خریدار</span>
                  <span>{order.customerName}</span>
                </div>
                <div className="summary-row">
                  <span>شماره تماس</span>
                  <span dir="ltr">{order.customerPhone}</span>
                </div>
                {order.customerAddress && (
                  <div className="summary-row summary-address">
                    <span>نشانی تحویل</span>
                    <span>{order.customerAddress}</span>
                  </div>
                )}
                <div className="summary-row">
                  <span>تعداد فروشگاه</span>
                  <span>{order.storeCount.toLocaleString('fa-IR')}</span>
                </div>
                <div className="summary-row summary-total">
                  <span>مبلغ کل کالاها</span>
                  <strong>{formatToman(order.total)}</strong>
                </div>
                {order.onlinePayable > 0 && (
                  <div className="summary-row summary-online">
                    <span>مانده پرداخت آنلاین</span>
                    <strong>{formatToman(order.onlinePayable)}</strong>
                  </div>
                )}
                {order.posPayable > 0 && (
                  <div className="summary-row summary-pos">
                    <span>قابل پرداخت با کارتخوان</span>
                    <strong>{formatToman(order.posPayable)}</strong>
                  </div>
                )}
                {(hasDelivery || hasSnapp) && (
                  <p className="summary-note">
                    این سفارش شامل ارسال با اسنپ است؛ کرایه حمل توسط اسنپ محاسبه می‌شود و در مبالغ بالا (جمع کالاها) لحاظ نشده است.
                    کد پیگیری پیک اسنپ پس از درخواست فروشنده در همین صفحه نمایش داده می‌شود.
                  </p>
                )}
                <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('orders')}>
                  بازگشت به سفارش‌های من
                </button>
                <button type="button" className="btn btn-ghost btn-block" onClick={() => navigate('home')}>
                  ادامه خرید
                </button>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
