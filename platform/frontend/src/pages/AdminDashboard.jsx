import { useEffect, useState } from 'react'
import { api } from '../api.js'
import StatusBadge from '../components/StatusBadge.jsx'
import CategoryManager from './CategoryManager.jsx'

const FILTERS = [
  { id: 'pending', label: 'در انتظار تأیید', stat: 'pending' },
  { id: 'approved', label: 'تأییدشده', stat: 'approved' },
  { id: 'rejected', label: 'ردشده', stat: 'rejected' },
  { id: '', label: 'همه', stat: 'total' },
]

function formatDate(iso) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return '—'
  }
}

export default function AdminDashboard({ session, onLogout }) {
  const [section, setSection] = useState('vendors')
  const [filter, setFilter] = useState('pending')
  const [vendors, setVendors] = useState([])
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const [rejectingId, setRejectingId] = useState('')
  const [reason, setReason] = useState('')
  const [rejectError, setRejectError] = useState('')

  async function load(status) {
    setLoading(true)
    setError('')
    try {
      const data = await api.adminVendors(status)
      setVendors(data.vendors || [])
      setStats(data.stats || { pending: 0, approved: 0, rejected: 0, total: 0 })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(filter)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  function changeFilter(next) {
    setFilter(next)
    setNotice('')
    setError('')
    setRejectingId('')
    setReason('')
    setRejectError('')
  }

  async function approve(vendor) {
    const name = vendor.store?.name || 'این فروشگاه'
    if (!window.confirm(`فروشگاه «${name}» تأیید و در صفحه اصلی منتشر شود؟`)) return
    setBusyId(vendor.id)
    setError('')
    setNotice('')
    try {
      await api.approveVendor(vendor.id)
      setNotice(`فروشگاه «${name}» تأیید شد و اکنون برای مشتریان نمایش داده می‌شود.`)
      setRejectingId('')
      await load(filter)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  async function reject(vendor) {
    if (reason.trim().length < 3) {
      setRejectError('دلیل رد را وارد کنید (حداقل ۳ کاراکتر).')
      return
    }
    const name = vendor.store?.name || 'این فروشگاه'
    setBusyId(vendor.id)
    setError('')
    setNotice('')
    setRejectError('')
    try {
      await api.rejectVendor(vendor.id, reason.trim())
      setNotice(
        vendor.status === 'approved'
          ? `تأیید فروشگاه «${name}» لغو شد و از صفحه اصلی برداشته شد.`
          : `درخواست فروشگاه «${name}» رد شد.`
      )
      setRejectingId('')
      setReason('')
      await load(filter)
    } catch (err) {
      setRejectError(err.message)
    } finally {
      setBusyId('')
    }
  }

  function startReject(vendor) {
    setRejectingId(vendor.id)
    setReason('')
    setRejectError('')
  }

  function cancelReject() {
    setRejectingId('')
    setReason('')
    setRejectError('')
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">پنل مدیریت</span>
            <h1>{section === 'vendors' ? 'بررسی و تأیید فروشندگان' : 'مدیریت دسته‌بندی‌های مشترک'}</h1>
            <p>
              {section === 'vendors'
                ? 'درخواست‌های ثبت‌نام فروشگاه‌ها را بررسی کنید؛ فقط فروشگاه‌های تأییدشده عمومی می‌شوند.'
                : 'تاکسونومی مشترک محصولات را تعریف و مدیریت کنید؛ همه فروشندگان از این دسته‌بندی‌ها استفاده می‌کنند.'}
            </p>
          </div>
          <div className="page-head-actions">
            <span className="nav-user">مدیر: {session.user.username}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              خروج از حساب
            </button>
          </div>
        </div>

        <div className="section-tabs" role="tablist" aria-label="بخش‌های مدیریت">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'vendors'}
            className={`section-tab${section === 'vendors' ? ' active' : ''}`}
            onClick={() => setSection('vendors')}
          >
            👥 فروشندگان
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'categories'}
            className={`section-tab${section === 'categories' ? ' active' : ''}`}
            onClick={() => setSection('categories')}
          >
            🗂️ دسته‌بندی‌ها
          </button>
        </div>

        {section === 'categories' ? (
          <CategoryManager />
        ) : (
          <>
        <div className="stat-grid" aria-label="آمار فروشندگان">
          <button type="button" className={`stat-card ${filter === 'pending' ? 'active' : ''}`} onClick={() => changeFilter('pending')}>
            <span className="stat-icon stat-pending" aria-hidden="true">⏳</span>
            <span className="stat-label">در انتظار تأیید</span>
            <strong>{stats.pending}</strong>
          </button>
          <button type="button" className={`stat-card ${filter === 'approved' ? 'active' : ''}`} onClick={() => changeFilter('approved')}>
            <span className="stat-icon stat-approved" aria-hidden="true">✅</span>
            <span className="stat-label">تأییدشده</span>
            <strong>{stats.approved}</strong>
          </button>
          <button type="button" className={`stat-card ${filter === 'rejected' ? 'active' : ''}`} onClick={() => changeFilter('rejected')}>
            <span className="stat-icon stat-rejected" aria-hidden="true">⛔</span>
            <span className="stat-label">ردشده</span>
            <strong>{stats.rejected}</strong>
          </button>
          <button type="button" className={`stat-card ${filter === '' ? 'active' : ''}`} onClick={() => changeFilter('')}>
            <span className="stat-icon stat-total" aria-hidden="true">👥</span>
            <span className="stat-label">کل فروشندگان</span>
            <strong>{stats.total}</strong>
          </button>
        </div>

        <div className="filter-bar" role="tablist" aria-label="فیلتر وضعیت فروشندگان">
          {FILTERS.map((item) => (
            <button
              key={item.id || 'all'}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              className={`filter-tab ${filter === item.id ? 'active' : ''}`}
              onClick={() => changeFilter(item.id)}
            >
              {item.label}
              <span>{stats[item.stat] ?? 0}</span>
            </button>
          ))}
        </div>

        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
        {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

        {loading && <div className="empty-state">در حال دریافت درخواست‌ها…</div>}

        {!loading && !error && vendors.length === 0 && (
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">📭</span>
            <h3>
              {filter === 'pending' && 'درخواست جدیدی در انتظار بررسی نیست'}
              {filter === 'approved' && 'هنوز فروشگاه تأییدشده‌ای وجود ندارد'}
              {filter === 'rejected' && 'درخواست ردشده‌ای وجود ندارد'}
              {filter === '' && 'هنوز فروشنده‌ای ثبت‌نام نکرده است'}
            </h3>
            <p>
              {filter === 'pending'
                ? 'به‌محض ثبت‌نام فروشنده جدید، درخواست او اینجا نمایش داده می‌شود.'
                : 'می‌توانید فیلتر دیگری را انتخاب کنید.'}
            </p>
          </div>
        )}

        {!loading && !error && vendors.length > 0 && (
          <div className="vendor-list">
            {vendors.map((vendor) => {
              const store = vendor.store || {}
              const busy = busyId === vendor.id
              const isRejecting = rejectingId === vendor.id
              return (
                <article className="card vendor-card" key={vendor.id}>
                  <div className="vendor-main">
                    <div className="vendor-avatar" aria-hidden="true">
                      {(store.name || 'ف').trim().charAt(0)}
                    </div>
                    <div className="vendor-info">
                      <div className="vendor-title-row">
                        <h3>{store.name || 'فروشگاه بدون نام'}</h3>
                        <StatusBadge status={vendor.status} label={vendor.statusLabel} />
                      </div>
                      <p className="vendor-sub">
                        {vendor.ownerName} · {vendor.user.username}
                        {store.city ? ` · ${store.city}` : ''}
                      </p>
                      <p className="vendor-desc">
                        {store.description || 'بدون توضیح'}
                      </p>
                      <div className="vendor-meta">
                        <span>📞 <span dir="ltr">{vendor.phone}</span></span>
                        {store.address && <span>📍 {store.address}</span>}
                        <span>🗓️ ثبت‌نام: {formatDate(vendor.createdAt)}</span>
                        {vendor.user.email && <span dir="ltr">✉️ {vendor.user.email}</span>}
                      </div>
                      {vendor.status === 'rejected' && vendor.rejectionReason && (
                        <div className="reject-reason">
                          <b>دلیل رد:</b> {vendor.rejectionReason}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="vendor-actions">
                    {vendor.status !== 'approved' && (
                      <button
                        type="button"
                        className="btn btn-success"
                        disabled={busy}
                        onClick={() => approve(vendor)}
                      >
                        {busy && !isRejecting ? 'در حال انجام…' : vendor.status === 'rejected' ? 'تأیید مجدد' : 'تأیید فروشگاه'}
                      </button>
                    )}
                    {vendor.status !== 'rejected' && !isRejecting && (
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        disabled={busy}
                        onClick={() => startReject(vendor)}
                      >
                        {vendor.status === 'approved' ? 'لغو تأیید و برداشتن از نمایش' : 'رد درخواست'}
                      </button>
                    )}
                  </div>

                  {isRejecting && (
                    <div className="reject-box">
                      <label htmlFor={`reason-${vendor.id}`}>
                        {vendor.status === 'approved'
                          ? 'دلیل لغو تأیید و برداشتن فروشگاه از نمایش عمومی:'
                          : 'دلیل رد درخواست فروشنده:'}
                      </label>
                      <textarea
                        id={`reason-${vendor.id}`}
                        rows="2"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="مثلاً نشانی ناقص است یا اطلاعات تماس معتبر نیست"
                        autoFocus
                      />
                      {rejectError && <div className="inline-error">⛔ {rejectError}</div>}
                      <div className="reject-box-actions">
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busy}
                          onClick={() => reject(vendor)}
                        >
                          {busy ? 'در حال ثبت…' : vendor.status === 'approved' ? 'ثبت لغو تأیید' : 'ثبت رد درخواست'}
                        </button>
                        <button type="button" className="btn btn-ghost" disabled={busy} onClick={cancelReject}>
                          انصراف
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
          </>
        )}
      </div>
    </div>
  )
}
