import { useState } from 'react';
import { api, ApiError } from '../api.js';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('')
    setBusy(true)
    try {
      const d = await api.login(username.trim(), password)
      onLogin(d)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'خطا در برقراری ارتباط با سرور')
    }
    setBusy(false)
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="login-logo">🛒</div>
        <h1>مدیریت مالی سوپرمارکت</h1>
        <p className="login-sub">برای ورود، نام کاربری و رمز عبور را وارد کنید</p>

        <div className="field">
          <label>نام کاربری</label>
          <input value={username} onChange={e => setUsername(e.target.value)}
            placeholder="admin" autoComplete="username" autoFocus />
        </div>
        <div className="field">
          <label>رمز عبور</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)}
            placeholder="••••••" autoComplete="current-password" />
        </div>

        {error && <div className="login-error">⛔ {error}</div>}

        <button className="btn green" type="submit" disabled={busy}>
          {busy ? 'در حال بررسی…' : 'ورود'}
        </button>

        <p className="login-hint">
          ورود اول بار: نام کاربری <b>admin</b> و رمز <b>admin1234</b> —
          بعد از ورود، از تب «⚙️ سیستم» رمز را عوض کنید.
        </p>
      </form>
    </div>
  );
}