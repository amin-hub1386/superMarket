import { useState } from 'react'
import { api } from '../api.js'
import StatusBadge from '../components/StatusBadge.jsx'
import VendorProducts from './VendorProducts.jsx'
import VendorOrders from './VendorOrders.jsx'

function toForm(vendor) {
  const store = vendor.store || {}
  return {
    email: vendor.user?.email || '',
    ownerName: vendor.ownerName || '',
    phone: vendor.phone || '',
    storeName: store.name || '',
    city: store.city || '',
    address: store.address || '',
    description: store.description || '',
    deliveryAvailable: store.deliveryAvailable ?? true,
    pickupAvailable: store.pickupAvailable ?? true,
  }
}

const STATUS_HELP = {
  pending: {
    title: 'درخواست شما در انتظار تأیید مدیر پلتفرم است',
    text: 'تا زمان بررسی می‌توانید اطلاعات فروشگاه را ویرایش و ذخیره کنید. فروشگاه پس از تأیید در صفحه اصلی نمایش داده می‌شود.',
  },
  approved: {
    title: 'فروشگاه شما تأیید شده است',
    text: 'فروشگاه شما اکنون برای مشتریان در صفحه اصلی نمایش داده می‌شود. در صورت نیاز می‌توانید اطلاعات پروفایل را به‌روزرسانی کنید.',
  },
  rejected: {
    title: 'درخواست شما رد شده است',
    text: 'دلیل رد را ببینید، اطلاعات لازم را اصلاح کنید و دوباره ذخیره کنید تا درخواست شما برای بررسی مجدد ارسال شود.',
  },
}

export default function VendorDashboard({ session, onSessionChange, onLogout }) {
  const vendor = session.vendor
  const [section, setSection] = useState('profile')
  const [form, setForm] = useState(() => toForm(vendor))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const help = STATUS_HELP[vendor.status] || STATUS_HELP.pending
  const wasRejected = vendor.status === 'rejected'

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function toggle(key) {
    setForm((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  async function save(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    if (!form.ownerName.trim() || !form.phone.trim() || !form.storeName.trim() || !form.city.trim() || !form.address.trim()) {
      setError('لطفاً فیلدهای الزامی را کامل کنید.')
      return
    }
    if (!form.deliveryAvailable && !form.pickupAvailable) {
      setError('حداقل یکی از روش‌های ارسال یا تحویل حضوری باید فعال باشد.')
      return
    }

    setSaving(true)
    try {
      const updated = await api.updateProfile(form)
      setForm(toForm(updated))
      onSessionChange({ ...session, vendor: updated })
      if (wasRejected && updated.status === 'pending') {
        setNotice('اطلاعات ذخیره شد و درخواست شما دوباره برای بررسی ارسال شد.')
      } else {
        setNotice('اطلاعات فروشگاه با موفقیت ذخیره شد.')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">پنل فروشنده</span>
            <h1>{vendor.store?.name || 'فروشگاه من'}</h1>
            <p>
              {section === 'products'
                ? 'کاتالوگ اختصاصی فروشگاه: افزودن، ویرایش، آرشیو و بازگردانی محصولات.'
                : section === 'orders'
                  ? 'سفارش‌های فرعی فروشگاه: آماده‌سازی، تأیید پرداخت POS آزمایشی، درخواست پیک اسنپ، تکمیل یا لغو سفارش.'
                  : 'اطلاعات فروشگاه و وضعیت تأیید خود را از این بخش مدیریت کنید.'}
            </p>
          </div>
          <div className="page-head-actions">
            <StatusBadge status={vendor.status} label={vendor.statusLabel} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              خروج از حساب
            </button>
          </div>
        </div>

        <div className={`alert ${vendor.status === 'approved' ? 'alert-success' : vendor.status === 'rejected' ? 'alert-error' : 'alert-warning'}`}>
          <strong>{help.title}</strong>
          <p>{help.text}</p>
          {vendor.status === 'rejected' && vendor.rejectionReason && (
            <p className="alert-reason">دلیل مدیر: {vendor.rejectionReason}</p>
          )}
        </div>

        <div className="section-tabs" role="tablist" aria-label="بخش‌های پنل فروشنده">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'profile'}
            className={`section-tab${section === 'profile' ? ' active' : ''}`}
            onClick={() => setSection('profile')}
          >
            🏪 پروفایل فروشگاه
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'products'}
            className={`section-tab${section === 'products' ? ' active' : ''}`}
            onClick={() => setSection('products')}
          >
            📦 محصولات فروشگاه
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'orders'}
            className={`section-tab${section === 'orders' ? ' active' : ''}`}
            onClick={() => setSection('orders')}
          >
            🧾 سفارش‌ها
          </button>
        </div>

        {section === 'products' ? (
          <VendorProducts storeApproved={vendor.status === 'approved'} />
        ) : section === 'orders' ? (
          <VendorOrders />
        ) : (
          <>
        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
        {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

        <div className="dashboard-grid">
          <form className="card form-card" onSubmit={save} noValidate>
            <div className="card-head">
              <h2>اطلاعات فروشگاه</h2>
              <p>
                {wasRejected
                  ? 'پس از اصلاح اطلاعات و ذخیره، درخواست شما دوباره بررسی می‌شود.'
                  : 'تغییرات پس از ذخیره برای مدیر پلتفرم قابل مشاهده است.'}
              </p>
            </div>

            <fieldset className="form-section">
              <legend>حساب و مسئول فروشگاه</legend>
              <div className="form-grid">
                <div className="field">
                  <label>نام کاربری</label>
                  <input value={vendor.user.username} readOnly dir="ltr" className="input-readonly" />
                </div>
                <div className="field">
                  <label htmlFor="br-email">ایمیل</label>
                  <input
                    id="br-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => update('email', e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                  />
                </div>
                <div className="field">
                  <label htmlFor="br-owner">نام و نام خانوادگی مسئول *</label>
                  <input
                    id="br-owner"
                    value={form.ownerName}
                    onChange={(e) => update('ownerName', e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="br-phone">شماره تماس *</label>
                  <input
                    id="br-phone"
                    value={form.phone}
                    onChange={(e) => update('phone', e.target.value)}
                    inputMode="tel"
                    dir="ltr"
                    required
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="form-section">
              <legend>اطلاعات فروشگاه</legend>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="br-store">نام فروشگاه *</label>
                  <input
                    id="br-store"
                    value={form.storeName}
                    onChange={(e) => update('storeName', e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="br-city">شهر *</label>
                  <input
                    id="br-city"
                    value={form.city}
                    onChange={(e) => update('city', e.target.value)}
                    required
                  />
                </div>
                <div className="field field-wide">
                  <label htmlFor="br-address">نشانی فروشگاه *</label>
                  <textarea
                    id="br-address"
                    rows="2"
                    value={form.address}
                    onChange={(e) => update('address', e.target.value)}
                    required
                  />
                </div>
                <div className="field field-wide">
                  <label htmlFor="br-desc">توضیح کوتاه فروشگاه</label>
                  <textarea
                    id="br-desc"
                    rows="2"
                    value={form.description}
                    onChange={(e) => update('description', e.target.value)}
                  />
                </div>
              </div>
            </fieldset>

            <fieldset className="form-section">
              <legend>روش‌های ارائه خدمات</legend>
              <div className="check-row">
                <label className="check-card">
                  <input
                    type="checkbox"
                    checked={form.deliveryAvailable}
                    onChange={() => toggle('deliveryAvailable')}
                  />
                  <span>
                    <b>ارسال با اسنپ</b>
                    <small>ارسال توسط پیک اسنپ (اسنپ‌باکس)</small>
                  </span>
                </label>
                <label className="check-card">
                  <input
                    type="checkbox"
                    checked={form.pickupAvailable}
                    onChange={() => toggle('pickupAvailable')}
                  />
                  <span>
                    <b>تحویل حضوری</b>
                    <small>آماده‌سازی و تحویل در فروشگاه</small>
                  </span>
                </label>
              </div>
            </fieldset>

            <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={saving}>
              {saving ? 'در حال ذخیره…' : wasRejected ? 'ذخیره و ارسال مجدد برای بررسی' : 'ذخیره تغییرات'}
            </button>
          </form>

          <aside className="dashboard-aside">
            <div className="card preview-card">
              <div className="preview-cover" aria-hidden="true">
                <span>{(form.storeName || 'ف').trim().charAt(0)}</span>
              </div>
              <div className="preview-body">
                <div className="preview-head">
                  <h3>{form.storeName || 'نام فروشگاه'}</h3>
                  <StatusBadge status={vendor.status} label={vendor.statusLabel} />
                </div>
                <p className="muted-text">📍 {form.city || 'شهر'}</p>
                <p className="preview-desc">
                  {form.description || 'توضیح کوتاه فروشگاه اینجا نمایش داده می‌شود.'}
                </p>
                <div className="store-tags">
                  {form.deliveryAvailable && <span className="chip">ارسال با اسنپ</span>}
                  {form.pickupAvailable && <span className="chip">تحویل حضوری</span>}
                </div>
                <div className="preview-meta">
                  <span>مسئول: {form.ownerName || '—'}</span>
                  <span dir="ltr">📞 {form.phone || '—'}</span>
                </div>
              </div>
            </div>

            <div className="card info-card">
              <h3>وضعیت نمایش عمومی</h3>
              {vendor.status === 'approved' ? (
                <p>✅ فروشگاه شما در بخش «فروشگاه‌های تأییدشده» صفحه اصلی دیده می‌شود.</p>
              ) : (
                <p>🔒 تا زمان تأیید مدیر پلتفرم، فروشگاه شما در صفحه اصلی نمایش داده نمی‌شود.</p>
              )}
              <div className="info-row">
                <span>نام کاربری</span>
                <code dir="ltr">{vendor.user.username}</code>
              </div>
              <div className="info-row">
                <span>وضعیت</span>
                <StatusBadge status={vendor.status} label={vendor.statusLabel} />
              </div>
            </div>
          </aside>
        </div>
          </>
        )}
      </div>
    </div>
  )
}
