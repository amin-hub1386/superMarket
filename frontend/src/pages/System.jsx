import { useEffect, useState } from 'react';
import { api, ApiError } from '../api.js';
import { toast } from '../components/Toast.jsx';
import { faNumNoSep } from '../utils/jalali.js';

const faTime = ms => new Date(ms).toLocaleString('fa-IR');

export default function System({ operator }) {
  const [loading, setLoading] = useState(true);
  const [backups, setBackups] = useState([]);
  const [status, setStatus] = useState(null);
  const [audits, setAudits] = useState([]);
  const [integrity, setIntegrity] = useState(null);
  const [busy, setBusy] = useState(false);

  // فرم تغییر رمز
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');

  // مرحله بازیابی
  const [pendingSnap, setPendingSnap] = useState(null);
  const [pendingReport, setPendingReport] = useState(null);

  async function refresh() {
    try {
      const [b, s, a] = await Promise.all([
        api.backups(), api.backupsStatus(), api.audit(100),
      ]);
      setBackups(b); setStatus(s); setAudits(a);
    } catch (e) { toast(e.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  async function runIntegrity() {
    setBusy(true)
    try {
      const d = await api.integrityCheck()
      setIntegrity(d)
      toast(d.healthy ? '✅ سلامت مالی تأیید شد — مغایرتی نیست' : `⛔ ${d.errors.length} مغایرت پیدا شد`)
    } catch (e) { toast(e.message) }
    setBusy(false)
  }

  async function backupNow() {
    try {
      const r = await api.createBackup('manual')
      await refresh()
      toast('✅ پشتیبان ساخته شد: ' + r.name)
    } catch (e) { toast(e.message) }
  }

  async function backupAuto() {
    try {
      const r = await api.autoBackup()
      if (r.skipped) toast(`پشتیبان خودکار اخیر هست — رد شد (${r.hoursLeft} ساعت تا بعدی)`)
      else { await refresh(); toast('✅ پشتیبان خودکار ساخته شد: ' + r.name) }
    } catch (e) { toast(e.message) }
  }

  async function changePassword(e) {
    e.preventDefault()
    try {
      await api.changePassword(oldPass, newPass)
      setOldPass(''); setNewPass('')
      toast('✅ رمز عبور تغییر کرد')
    } catch (e) { toast(e.message) }
  }

  async function pickImportFile(file) {
    setBusy(true); setPendingSnap(null); setPendingReport(null)
    try {
      const snap = JSON.parse(await file.text())
      // مرحله ۱: اعتبارسنجی بدون تغییر
      const rep = await api.validateBackup(snap)
      setPendingSnap(snap)
      setPendingReport(rep)
      toast('✅ فایل معتبر است — برای اجرای بازیابی، تأیید بگیرید')
    } catch (e) {
      const errs = e instanceof ApiError && e.payload?.validation?.errors
      toast('⛔ ' + (e.message || 'فایل معتبر نیست') + (errs ? ` — ${errs.slice(0, 3).join(' | ')}` : ''))
    }
    setBusy(false)
  }

  async function doImport() {
    if (!pendingSnap) return
    const occupied = pendingReport?.tables
      ? Object.values(pendingReport.tables).some(n => n > 0) && false : null
    if (!confirm('بازیابی روی دیتابیسِ فعلی اجرا شود؟\n(قبل از بازیابی، به‌صورت خودکار از داده‌های فعلی پشتیبان اضطراری گرفته می‌شود)')) return
    setBusy(true)
    try {
      const r = await api.importBackup(pendingSnap, true)
      await refresh()
      setPendingSnap(null); setPendingReport(null)
      toast(`✅ بازیابی شد: ${faNumNoSep(Object.values(r.imported || {}).reduce((s2, x2) => s2 + x2, 0))} ردیف` +
        (r.safetyBackup ? ` — پشتیبان اضطراری: ${r.safetyBackup}` : ''))
    } catch (e) { toast(e.message) }
    setBusy(false)
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>

  return (
    <main className="page active">
      <header>
        <div>
          <h1>⚙️ سیستم و حفاظت از اطلاعات</h1>
          <p>پشتیبان‌گیری، بازیابی، سلامت مالی، امنیت و تاریخچه تغییرات</p>
        </div>
        <div className="today">
          آخرین پشتیبان: {status?.lastBackupAt ? faTime(status.lastBackupAt) : '—'}
        </div>
      </header>

      {/* ---------- امنیت ---------- */}
      <div className="row">
        <section className="panel">
          <h2>🔐 امنیت و نشست</h2>
          <p className="note">کاربر جاری: <b>{operator?.displayName}</b> — نشست شما حداکثر ۱۲ ساعت اعتبار دارد.</p>
          <form onSubmit={changePassword}>
            <div className="row" style={{ gap: 10 }}>
              <div className="field">
                <label>رمز فعلی</label>
                <input type="password" value={oldPass} onChange={e2 => setOldPass(e2.target.value)} required />
              </div>
              <div className="field">
                <label>رمز جدید (حداقل ۶ کاراکتر)</label>
                <input type="password" value={newPass} onChange={e2 => setNewPass(e2.target.value)} required />
              </div>
            </div>
            <button className="btn" type="submit">🔑 تغییر رمز عبور</button>
          </form>
          <p className="note" style={{ marginTop: 8 }}>
            عملیات حساس (حذف تراکنش/محصول، پاک‌کردن همه) فقط با تأیید صریح سمت سرور اجرا می‌شوند و همه‌چیز در تاریخچه ثبت می‌شود.
          </p>
        </section>

        <section className="panel">
          <h2>🩺 کنترل صحت اطلاعات مالی</h2>
          <div className="backup-actions">
            <button className="btn green" style={{ width: 'auto', padding: '8px 16px' }} disabled={busy} onClick={runIntegrity}>
              {busy ? 'در حال بررسی…' : '🔍 بررسی مغایرت‌ها'}
            </button>
            {integrity && (integrity.healthy
              ? <span className="ok-badge">✅ سالم</span>
              : <span className="bad-badge">⛔ {integrity.errors.length} مغایرت</span>)}
          </div>
          {integrity && (
            <div className="int-list">
              <div><b>خلاصه:</b> درآمد {faNumNoSep(integrity.summary.income).replace(/[۰-۹]/g, d => d)} —
                هزینه {integrity.summary.expense.toLocaleString('fa-IR')} —
                سود {integrity.summary.profit.toLocaleString('fa-IR')} تومان</div>
              <div>صندوق نقدی: <b>{integrity.summary.cashBalance.toLocaleString('fa-IR')}</b> —
                حساب بانکی: <b>{integrity.summary.bankBalance.toLocaleString('fa-IR')}</b> تومان</div>
              {integrity.errors.map((x2, i) => <div className="e" key={'e' + i}>⛔ {x2}</div>)}
              {integrity.warnings.map((x2, i) => <div className="w" key={'w' + i}>⚠️ {x2}</div>)}
            </div>
          )}
        </section>
      </div>

      {/* ---------- پشتیبان‌گیری ---------- */}
      <section className="panel">
        <h2>💾 پشتیبان‌گیری</h2>
        <div className="backup-actions">
          <button className="btn green" style={{ width: 'auto', padding: '8px 16px' }} onClick={backupNow}>💾 پشتیبان دستی جدید</button>
          <button className="btn" style={{ width: 'auto', padding: '8px 16px' }} onClick={backupAuto}>🔄 خودکار (روزانه)</button>
          <a className="csv-btn" href={api.backupUrl('__latest__').replace('__latest__', backups[0]?.name || '')}
            onClick={e => { if (!backups[0]) { e.preventDefault(); toast('فایلی برای دانلود نیست') } }}>📥 دانلود آخرین پشتیبان</a>
          <label className="csv-btn" style={{ cursor: busy ? 'wait' : 'pointer' }}>
            {busy ? 'در حال بررسی فایل…' : '📤 بازیابی از فایل (اعتبارسنجی → تأیید)'}
            <input type="file" accept="application/json" style={{ display: 'none' }}
              onChange={e => e.target.files[0] && pickImportFile(e.target.files[0])} />
          </label>
        </div>
        <p className="note">
          ساختار پشتیبان نسخه‌بندی‌شده است (formatVersion)؛ هر فایل قبل از بازیابی کامل اعتبارسنجی می‌شود و
          روی دیتابیسِ پر، فقط با تأیید صریح و پس از گرفتن «پشتیبان اضطراری» اجرا می‌شود. برای خودکارِ روزانه،
          Task Scheduler ویندوز را روی <code>python manage.py auto_backup</code> تنظیم کنید.
        </p>

        {pendingSnap && (
          <div className="login-error" style={{ textAlign: 'right', display: 'block' }}>
            <b>گزارش اعتبارسنجی فایل:</b>{' '}
            {Object.entries(pendingReport?.tables || {}).map(([k, v]) => `${k}: ${faNumNoSep(v)}`).join('، ')}
            <div style={{ marginTop: 8 }}>
              <button className="btn red" style={{ width: 'auto', padding: '8px 16px', marginTop: 6 }} onClick={doImport}>
                ⚠️ تأیید و بازیابی (اول پشتیبان اضطراری گرفته می‌شود)
              </button>
              <button className="danger-btn" style={{ marginTop: 6, marginRight: 6 }} onClick={() => { setPendingSnap(null); setPendingReport(null) }}>لغو</button>
            </div>
          </div>
        )}

        <table className="data">
          <thead><tr><th>فایل پشتیبان</th><th>حجم</th><th>زمان</th><th></th></tr></thead>
          <tbody>
            {backups.map(b => (
              <tr key={b.name}>
                <td className="mono">{b.name}</td>
                <td className="amount">{faNumNoSep(b.size)} بایت</td>
                <td className="note">{faTime(b.mtime)}</td>
                <td>
                  <a className="csv-btn" href={api.backupUrl(b.name)}>📥 دانلود</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {backups.length === 0 && <div className="empty">هنوز پشتیبانی ساخته نشده است.</div>}
      </section>

      {/* ---------- خروجی‌ها ---------- */}
      <section className="panel">
        <h2>📤 خروجی‌ها</h2>
        <div className="backup-actions">
          <a className="csv-btn" href="/api/export/excel/?type=transactions">📊 Excel تراکنش‌ها</a>
          <a className="csv-btn" href="/api/export/excel/?type=products">📊 Excel انبار</a>
          <a className="csv-btn" href="/api/export/excel/?type=purchases">📊 Excel خرید</a>
          <button className="danger-btn" onClick={() => window.print()}>🖨 خروجی PDF (چاپ)</button>
        </div>
      </section>

      {/* ---------- تاریخچه تغییرات ---------- */}
      <section className="panel">
        <h2>📜 تاریخچه تغییرات (قبل / بعد / کاربر)</h2>
        <div style={{ overflowX: 'auto', maxHeight: 420, overflowY: 'auto' }}>
          <table className="data">
            <thead><tr><th>زمان</th><th>عمل</th><th>مدل</th><th>کاربر</th><th>توضیح</th><th>قبل → بعد</th></tr></thead>
            <tbody>
              {audits.map(a => (
                <tr key={a.id}>
                  <td className="note" style={{ whiteSpace: 'nowrap' }}>{new Date(a.created).toLocaleString('fa-IR')}</td>
                  <td><span className={'badge ' + (a.action === 'create' ? 'in' : a.action === 'delete' ? 'ex' : '')}>
                    {a.action === 'create' ? 'ایجاد' : a.action === 'delete' ? 'حذف' : a.action === 'update' ? 'ویرایش' : a.action}
                  </span></td>
                  <td className="note">{a.model}</td>
                  <td className="note">{a.operator || '—'}</td>
                  <td className="note">{a.detail || '—'}</td>
                  <td className="note mono">
                    {(a.before || a.after) ? (
                      <details>
                        <summary style={{ cursor: 'pointer' }}>مشاهده</summary>
                        {a.before && <div><b>قبل:</b> {JSON.stringify(a.before).slice(0, 220)}</div>}
                        {a.after && <div><b>بعد:</b> {JSON.stringify(a.after).slice(0, 220)}</div>}
                      </details>
                    ) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {audits.length === 0 && <div className="empty">تغیینی ثبت نشده است.</div>}
      </section>
    </main>
  );
}