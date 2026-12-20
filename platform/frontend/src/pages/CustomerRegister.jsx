import { useState } from 'react'
import { api } from '../api.js'

const EMPTY_FORM = {
  username: '',
  password: '',
  email: '',
  fullName: '',
  phone: '',
  address: '',
}

function withNext(route) {
  const query = window.location.hash.split('?')[1]
  return query ? `${route}?${query}` : route
}

export default function CustomerRegister({ onAuthed, navigate }) {
  const [form, setForm] = useState(EMPTY_FORM)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit(e) {
    e.preventDefault()
    setError('')

    if (!form.username.trim() || !form.password) {
      setError('نام کاربری و رمز عبور را وارد کنید.')
      return
    }
    if (form.username.trim().length < 3) {
      setError('نام کاربری باید حداقل ۳ کاراکتر و بدون فاصله باشد.')
      return
    }
    if (form.password.length < 6) {
      setError('رمز عبور باید حداقل ۶ کاراکتر باشد.')
      return
    }
    if (form.fullName.trim().length < 2) {
      setError('نام و نام خانوادگی را وارد کنید.')
      return
    }
    if (form.phone.trim().length < 10) {
      setError('شماره تماس معتبر وارد کنید.')
      return
    }

    setBusy(true)
    try {
      const data = await api.registerCustomer({
        username: form.username.trim(),
        password: form.password,
        email: form.email.trim(),
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
      })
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
          <span className="eyebrow">ساخت حساب مشتری</span>
          <h1>با حساب کاربری خود از چند فروشگاه خرید کنید</h1>
          <p>
            برای ثبت سفارش و پیگیری آن باید حساب کاربری داشته باشید. سبد خرید چندفروشگاهی شما
            در همین مرورگر نگه داشته می‌شود و پس از ورود، سفارش‌ها به حساب شما ثبت می‌شوند.
          </p>
          <ul className="check-list">
            <li>ثبت سفارش از چند فروشگاه در یک مرحله</li>
            <li>پیگیری سفارش‌ها و وضعیت پرداخت در بخش «سفارش‌های من»</li>
            <li>انتخاب تحویل حضوری یا ارسال با اسنپ برای هر فروشگاه</li>
          </ul>
        </div>

        <form className="card form-card" onSubmit={submit} noValidate>
          <div className="card-head">
            <h2>ثبت‌نام مشتری</h2>
            <p>فیلدهای دارای ستاره الزامی هستند؛ نشانی را می‌توانید هنگام ثبت سفارش هم تکمیل کنید.</p>
          </div>

          {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}

          <fieldset className="form-section">
            <legend>حساب کاربری</legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cust-username">نام کاربری *</label>
                <input
                  id="cust-username"
                  value={form.username}
                  onChange={(e) => update('username', e.target.value)}
                  placeholder="مثلاً sara_ahmadi"
                  autoComplete="username"
                  dir="ltr"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="cust-password">رمز عبور *</label>
                <input
                  id="cust-password"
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
                <label htmlFor="cust-email">ایمیل (اختیاری)</label>
                <input
                  id="cust-email"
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
            <legend>اطلاعات خریدار</legend>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="cust-name">نام و نام خانوادگی *</label>
                <input
                  id="cust-name"
                  value={form.fullName}
                  onChange={(e) => update('fullName', e.target.value)}
                  placeholder="مثلاً سارا احمدی"
                  autoComplete="name"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="cust-phone">شماره تماس *</label>
                <input
                  id="cust-phone"
                  value={form.phone}
                  onChange={(e) => update('phone', e.target.value)}
                  placeholder="09121234567"
                  inputMode="tel"
                  dir="ltr"
                  autoComplete="tel"
                  required
                />
              </div>
              <div className="field field-wide">
                <label htmlFor="cust-address">نشانی تحویل (برای ارسال با اسنپ لازم است)</label>
                <textarea
                  id="cust-address"
                  rows="2"
                  value={form.address}
                  onChange={(e) => update('address', e.target.value)}
                  placeholder="شهر، خیابان، کوچه، پلاک و واحد"
                  autoComplete="street-address"
                />
              </div>
            </div>
          </fieldset>

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'در حال ثبت‌نام…' : 'ایجاد حساب مشتری'}
          </button>

          <p className="form-foot">
            قبلاً ثبت‌نام کرده‌اید؟{' '}
            <button type="button" className="link-btn" onClick={() => navigate(withNext('login'))}>
              وارد شوید
            </button>
            {' · '}
            <button type="button" className="link-btn" onClick={() => navigate('register')}>
              ثبت‌نام فروشگاه
            </button>
          </p>
        </form>
      </div>
    </div>
  )
}
