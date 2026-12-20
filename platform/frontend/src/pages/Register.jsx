import { useState } from 'react'
import { api } from '../api.js'

const EMPTY_FORM = {
  username: '',
  password: '',
  email: '',
  ownerName: '',
  phone: '',
  storeName: '',
  city: '',
  address: '',
  description: '',
  deliveryAvailable: true,
  pickupAvailable: true,
}

export default function Register({ onAuthed, navigate }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function toggle(key) {
    setForm((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')

    if (!form.username.trim() || !form.password) {
      setError('نام کاربری و رمز عبور را وارد کنید.')
      return
    }
    if (form.password.length < 6) {
      setError('رمز عبور باید حداقل ۶ کاراکتر باشد.')
      return
    }
    if (!form.ownerName.trim() || !form.phone.trim() || !form.storeName.trim() || !form.city.trim() || !form.address.trim()) {
      setError('لطفاً فیلدهای الزامی را کامل کنید.')
      return
    }
    if (!form.deliveryAvailable && !form.pickupAvailable) {
      setError('حداقل یکی از روش‌های ارسال یا تحویل حضوری باید فعال باشد.')
      return
    }

    setBusy(true)
    try {
      const data = await api.register({ ...form, username: form.username.trim() })
      onAuthed(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <div className="container auth-layout">
        <div className="auth-side">
          <span className="eyebrow">شروع همکاری</span>
          <h1>فروشگاه خود را به پلتفرم اضافه کنید</h1>
          <p>
            اطلاعات فروشگاه و مسئول آن را وارد کنید. پس از ثبت‌نام، درخواست شما برای بررسی
            به مدیر پلتفرم ارسال می‌شود و تا زمان تأیید، فروشگاه در صفحه اصلی نمایش داده نمی‌شود.
          </p>
          <ul className="check-list">
            <li>ثبت‌نام رایگان و ساده</li>
            <li>ویرایش اطلاعات تا زمان بررسی</li>
            <li>نمایش عمومی فقط پس از تأیید ادمین</li>
          </ul>
        </div>

        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="card-head">
            <h2>ثبت‌نام فروشنده</h2>
            <p>فیلدهای دارای ستاره الزامی هستند.</p>
          </div>

          {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}

          <fieldset className="form-section">
            <legend>حساب کاربری</legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="reg-username">نام کاربری *</label>
                <input
                  id="reg-username"
                  value={form.username}
                  onChange={(e) => update('username', e.target.value)}
                  placeholder="مثلاً store_tehran"
                  autoComplete="username"
                  dir="ltr"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-password">رمز عبور *</label>
                <input
                  id="reg-password"
                  type="password"
                  value={form.password}
                  onChange={(e) => update('password', e.target.value)}
                  placeholder="حداقل ۶ کاراکتر"
                  autoComplete="new-password"
                  dir="ltr"
                  required
                />
              </div>
              <div className="field field-wide">
                <label htmlFor="reg-email">ایمیل (اختیاری)</label>
                <input
                  id="reg-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => update('email', e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  dir="ltr"
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="form-section">
            <legend>اطلاعات فروشنده و فروشگاه</legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="reg-owner">نام و نام خانوادگی مسئول *</label>
                <input
                  id="reg-owner"
                  value={form.ownerName}
                  onChange={(e) => update('ownerName', e.target.value)}
                  placeholder="مثلاً علی محمدی"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-phone">شماره تماس *</label>
                <input
                  id="reg-phone"
                  value={form.phone}
                  onChange={(e) => update('phone', e.target.value)}
                  placeholder="۰۹۱۲... یا ۰۲۱..."
                  inputMode="tel"
                  dir="ltr"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-store">نام فروشگاه *</label>
                <input
                  id="reg-store"
                  value={form.storeName}
                  onChange={(e) => update('storeName', e.target.value)}
                  placeholder="مثلاً سوپرمارکت محله"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="reg-city">شهر *</label>
                <input
                  id="reg-city"
                  value={form.city}
                  onChange={(e) => update('city', e.target.value)}
                  placeholder="مثلاً تهران"
                  required
                />
              </div>
              <div className="field field-wide">
                <label htmlFor="reg-address">نشانی فروشگاه *</label>
                <textarea
                  id="reg-address"
                  rows="2"
                  value={form.address}
                  onChange={(e) => update('address', e.target.value)}
                  placeholder="خیابان، کوچه، پلاک"
                  required
                />
              </div>
              <div className="field field-wide">
                <label htmlFor="reg-desc">توضیح کوتاه فروشگاه (اختیاری)</label>
                <textarea
                  id="reg-desc"
                  rows="2"
                  value={form.description}
                  onChange={(e) => update('description', e.target.value)}
                  placeholder="مثلاً لبنیات، میوه و سبزیجات تازه، نان روزانه"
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

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'در حال ثبت‌نام…' : 'ایجاد حساب و ارسال برای بررسی'}
          </button>

          <p className="form-foot">
            قبلاً ثبت‌نام کرده‌اید؟{' '}
            <button type="button" className="link-btn" onClick={() => navigate('login')}>
              وارد شوید
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
