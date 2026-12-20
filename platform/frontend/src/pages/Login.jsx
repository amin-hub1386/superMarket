import { useState } from 'react'
import { api } from '../api.js'

function withNext(route) {
  const query = window.location.hash.split('?')[1]
  return query ? `${route}?${query}` : route
}

export default function Login({ onAuthed, navigate }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (!username.trim() || !password) {
      setError('نام کاربری و رمز عبور را وارد کنید.')
      return
    }
    setBusy(true)
    try {
      const data = await api.login(username.trim(), password)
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
          <span className="eyebrow">ورود به حساب</span>
          <h1>به مارکت‌پلیس سوپرمارکت خوش آمدید</h1>
          <p>
            مشتریان برای خرید و پیگیری سفارش، فروشندگان برای مدیریت فروشگاه و محصولات، و مدیر پلتفرم
            برای بررسی درخواست‌ها از همین بخش وارد می‌شوند.
          </p>
          <ul className="check-list">
            <li>مشتری: خرید از چند فروشگاه و مشاهده سفارش‌ها</li>
            <li>فروشنده: مدیریت پروفایل، محصولات و سفارش‌ها</li>
            <li>مدیر: تأیید فروشندگان و مدیریت دسته‌بندی‌ها</li>
          </ul>
        </div>

        <form className="card form-card form-card-narrow" onSubmit={submit} noValidate>
          <div className="card-head">
            <h2>ورود</h2>
            <p>نام کاربری و رمز عبور خود را وارد کنید.</p>
          </div>

          {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}

          <div className="field">
            <label htmlFor="login-username">نام کاربری</label>
            <input
              id="login-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="نام کاربری"
              autoComplete="username"
              dir="ltr"
              autoFocus
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">رمز عبور</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              autoComplete="current-password"
              dir="ltr"
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
            {busy ? 'در حال بررسی…' : 'ورود'}
          </button>

          <div className="demo-hint">
            <b>حساب‌های نمونه (پس از اجرای seed_demo با ‎--with-samples‎):</b>
            <span>مشتری: <code>customer_demo</code> / <code>customer1234</code></span>
            <span>مدیر: <code>admin</code> / <code>admin1234</code></span>
          </div>

          <p className="form-foot">
            حساب ندارید؟{' '}
            <button
              type="button"
              className="link-btn"
              onClick={() => navigate(withNext('register-customer'))}
            >
              ثبت‌نام مشتری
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
