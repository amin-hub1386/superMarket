import { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { orderStatusClass } from './OrderPage.jsx'
import { formatDate, formatQty, formatToman } from '../utils.js'

const FILTERS = [
  { id: 'all', label: 'همه', stat: null },
  { id: 'awaiting', label: 'در انتظار پرداخت آنلاین', stat: 'awaiting' },
  { id: 'new', label: 'جدید', stat: 'new' },
  { id: 'preparing', label: 'در حال آماده‌سازی', stat: 'preparing' },
  { id: 'ready', label: 'آماده / در انتظار پیک', stat: 'ready' },
  { id: 'completed', label: 'تکمیل‌شده', stat: 'completed' },
  { id: 'closed', label: 'لغو / منقضی', stat: 'closed' },
]

const EMPTY_STATS = {
  awaiting: 0, new: 0, preparing: 0, ready: 0, completed: 0, closed: 0,
}

const ACTION_LABELS = {
  accept: 'شروع آماده‌سازی',
  ready: 'آماده تحویل',
  complete: 'تکمیل سفارش',
  cancel: 'لغو سفارش',
}

function actionLabel(action, sub) {
  if (action === 'ready') {
    return sub.fulfillment === 'pickup' ? 'آماده تحویل حضوری شد' : 'آماده ارسال با اسنپ شد'
  }
  if (action === 'complete') {
    return sub.fulfillment === 'pickup' ? 'تحویل حضوری انجام شد' : 'تحویل با اسنپ انجام شد'
  }
  return ACTION_LABELS[action]
}

export default function VendorOrders() {
  const [suborders, setSuborders] = useState([])
  const [stats, setStats] = useState(EMPTY_STATS)
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyKey, setBusyKey] = useState('')

  async function load() {
    const data = await api.vendorSuborders()
    setSuborders(data.suborders || [])
    setStats({ ...EMPTY_STATS, ...(data.stats || {}) })
  }

  useEffect(() => {
    let alive = true
    api.vendorSuborders()
      .then((data) => {
        if (!alive) return
        setSuborders(data.suborders || [])
        setStats({ ...EMPTY_STATS, ...(data.stats || {}) })
      })
      .catch((err) => { if (alive) setError(err.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => {
    if (filter === 'all') return suborders
    if (filter === 'closed') {
      return suborders.filter((s) => ['cancelled', 'expired'].includes(s.status))
    }
    return suborders.filter((s) => s.status === filter)
  }, [suborders, filter])

  async function act(sub, action) {
    if (action === 'cancel') {
      let message = sub.paymentStatus === 'paid'
        ? `سفارش «${sub.orderCode}» لغو شود؟ موجودی آزاد و مبلغ پرداخت‌شده به‌صورت کامل بازپرداخت (آزمایشی) می‌شود.`
        : `سفارش «${sub.orderCode}» لغو شود؟ موجودی رزروشده آزاد می‌شود.`
      if (sub.fulfillment === 'delivery' && sub.snappTrackingCode) {
        message += ' درخواست پیک اسنپ این سفارش نیز لغو می‌شود.'
      }
      if (!window.confirm(message)) return
    }
    const key = `${sub.id}:${action}`
    setBusyKey(key)
    setError('')
    setNotice('')
    try {
      await api.suborderAction(sub.id, action)
      if (action === 'confirm_pos') setNotice('پرداخت POS به‌صورت آزمایشی تأیید شد.')
      else if (action === 'request_snapp') setNotice('درخواست پیک اسنپ ثبت شد و کد پیگیری آن برای مشتری نمایش داده می‌شود.')
      else if (action === 'cancel') setNotice('سفارش لغو و موجودی کالاها آزاد شد.')
      else setNotice('وضعیت سفارش به‌روزرسانی شد.')
      await load()
    } catch (err) {
      setError(err.message)
      try { await load() } catch { /* ignore */ }
    } finally {
      setBusyKey('')
    }
  }

  const totalCount = suborders.length

  return (
    <div>
      {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
      {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

      <div className="filter-bar" role="tablist" aria-label="فیلتر وضعیت سفارش‌ها">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={filter === item.id}
            className={`filter-tab${filter === item.id ? ' active' : ''}`}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
            <span>{item.stat ? (stats[item.stat] ?? 0).toLocaleString('fa-IR') : totalCount.toLocaleString('fa-IR')}</span>
          </button>
        ))}
      </div>

      {loading && <div className="empty-state">در حال دریافت سفارش‌ها…</div>}

      {!loading && filtered.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon" aria-hidden="true">🧾</span>
          <h3>{suborders.length === 0 ? 'هنوز سفارشی ثبت نشده است' : 'سفارشی با این فیلتر وجود ندارد'}</h3>
          <p>
            {suborders.length === 0
              ? 'سفارش‌های مشتریان پس از ثبت در صفحه فروشگاه شما، در همین بخش نمایش داده می‌شوند.'
              : 'فیلتر دیگری را امتحان کنید.'}
          </p>
        </div>
      )}

      {!loading && filtered.length > 0 && (
        <div className="vendor-order-list">
          {filtered.map((sub) => {
            const busy = (suffix) => busyKey === `${sub.id}:${suffix}`
            const anyBusy = busyKey.startsWith(`${sub.id}:`)
            const isPosUnpaid = sub.paymentMethod === 'pos' && sub.paymentStatus === 'unpaid'
            const isDelivery = sub.fulfillment === 'delivery'
            const needsSnapp = isDelivery && !sub.snappTrackingCode
            const canCancel = ['awaiting_payment', 'new', 'preparing', 'ready'].includes(sub.status)
            const completeHint = sub.paymentStatus !== 'paid'
              ? 'ابتدا پرداخت را تأیید کنید'
              : needsSnapp ? 'ابتدا پیک اسنپ را درخواست کنید' : ''
            return (
              <article className={`card vendor-order-card status-${sub.status}`} key={sub.id}>
                <div className="vendor-order-head">
                  <div>
                    <span className="eyebrow">سفارش فرعی · کد <span dir="ltr" className="tracking-code">{sub.orderCode}</span></span>
                    <h3>{sub.customerName}</h3>
                    <p className="muted-text">
                      📞 <span dir="ltr">{sub.customerPhone}</span> · ثبت: {formatDate(sub.createdAt)}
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
                    <b className={sub.paymentStatus === 'paid' ? 'text-green' : isPosUnpaid ? 'text-amber' : ''}>
                      {sub.paymentStatusLabel}
                    </b>
                  </div>
                  <div>
                    <span className="muted-text">مبلغ این فروشگاه</span>
                    <b>{formatToman(sub.itemsTotal)}</b>
                  </div>
                </div>

                {isDelivery && (
                  <div className="snapp-info">
                    <div>
                      <span className="eyebrow">ارسال با اسنپ (اسنپ‌باکس)</span>
                      <b>
                        {sub.snappTrackingCode
                          ? `کد پیگیری پیک اسنپ: ${sub.snappTrackingCode}`
                          : 'هنوز درخواست پیک اسنپ ثبت نشده است.'}
                      </b>
                    </div>
                    {sub.snappTrackingCode && (
                      <span className="badge badge-new">{sub.snappStatusLabel}</span>
                    )}
                  </div>
                )}

                {isDelivery && sub.customerAddress && (
                  <div className="order-hold-note">🛵 ارسال با اسنپ به: {sub.customerAddress}</div>
                )}
                {isPosUnpaid && sub.holdExpiresAt && (
                  <div className="order-hold-note">
                    ⏳ پرداخت POS هنوز تأیید نشده؛ مهلت رزرو موجودی تا: <b>{formatDate(sub.holdExpiresAt)}</b>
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

                {(canCancel || sub.status === 'new' || sub.status === 'preparing' || sub.status === 'ready') && (
                  <div className="vendor-order-actions">
                    {isPosUnpaid && ['new', 'preparing', 'ready'].includes(sub.status) && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={anyBusy}
                        onClick={() => act(sub, 'confirm_pos')}
                      >
                        {busy('confirm_pos') ? '…' : '💳 تأیید پرداخت POS (شبیه‌سازی کارتخوان)'}
                      </button>
                    )}
                    {sub.status === 'new' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={anyBusy}
                        onClick={() => act(sub, 'accept')}
                      >
                        {busy('accept') ? '…' : '📦 ' + actionLabel('accept', sub)}
                      </button>
                    )}
                    {sub.status === 'preparing' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={anyBusy}
                        onClick={() => act(sub, 'ready')}
                      >
                        {busy('ready') ? '…' : '✅ ' + actionLabel('ready', sub)}
                      </button>
                    )}
                    {sub.status === 'ready' && isDelivery && sub.paymentStatus === 'paid' && !sub.snappTrackingCode && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={anyBusy}
                        onClick={() => act(sub, 'request_snapp')}
                      >
                        {busy('request_snapp') ? '…' : '🛵 درخواست پیک اسنپ'}
                      </button>
                    )}
                    {sub.status === 'ready' && (
                      <button
                        type="button"
                        className="btn btn-success btn-sm"
                        disabled={anyBusy || sub.paymentStatus !== 'paid' || needsSnapp}
                        title={completeHint}
                        onClick={() => act(sub, 'complete')}
                      >
                        {busy('complete') ? '…' : '🏁 ' + actionLabel('complete', sub)}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        disabled={anyBusy}
                        onClick={() => act(sub, 'cancel')}
                      >
                        {busy('cancel') ? '…' : 'لغو سفارش'}
                      </button>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
