import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { toast } from '../components/Toast.jsx';
import { formatJDate, faNum, faNumNoSep, money, todayJ, g2j, jToStr } from '../utils/jalali.js';

export default function Reports() {
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState(null);
  const [pl, setPl] = useState(null);
  const [monthly, setMonthly] = useState([]);

  async function refresh() {
    try {
      const [d, p, m] = await Promise.all([
        api.dashboard(), api.reportPl(), api.reportMonthly(),
      ]);
      setDash(d); setPl(p); setMonthly(m);
    } catch (e) { toast(e.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  const todayStr = jToStr(...todayJ());
  const monthStart = jToStr(todayJ()[0], todayJ()[1], 1);

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>📊 داشبورد مدیریتی</h1>
          <p>سود و زیان واقعی، تحلیل فروش و هشدارها</p>
        </div>
        <div>
          <button className="csv-btn" style={{ marginLeft: 6 }}
            onClick={async () => { window.location.href = '/api/export/excel/?type=transactions'; toast('✅ فایل Excel تراکنش‌ها دانلود شد'); }}>
            📥 Excel تراکنش‌ها
          </button>
          <button className="csv-btn"
            onClick={async () => { window.location.href = '/api/export/excel/?type=products'; toast('✅ فایل Excel انبار دانلود شد'); }}>
            📥 Excel انبار
          </button>
        </div>
      </header>

      <section className="stats">
        <div className="stat inc"><div className="ico">📈</div><div className="lbl">درآمد (همه دوره‌ها)</div><div className="val">{money(dash.income)}</div></div>
        <div className="stat exp"><div className="ico">📉</div><div className="lbl">هزینه</div><div className="val">{money(dash.expense)}</div></div>
        <div className="stat prof"><div className="ico">💎</div><div className="lbl">سود ناخالص فروش</div><div className="val">{money(dash.profit)}</div></div>
        <div className="stat bal"><div className="ico">🧾</div><div className="lbl">تعداد فروش‌ها</div><div className="val">{faNumNoSep(dash.salesCount)}</div></div>
      </section>

      <div className="row">
        <section className="panel">
          <h2>گزارش سود و زیان واقعی</h2>
          <table className="data">
            <tbody>
              <tr><td>درآمد فروش</td><td className="amount in">+ {money(pl.income)}</td></tr>
              <tr><td>بهای تمام‌شده کالای فروش‌رفته (COGS)</td><td className="amount ex">− {money(pl.cogs)}</td></tr>
              <tr><td><b>سود ناخالص</b></td><td className="amount prof"><b>{money(pl.grossProfit)}</b></td></tr>
              <tr><td>جمع هزینه‌ها</td><td className="amount ex">− {money(pl.expense)}</td></tr>
              <tr><td><b>سود/زیان خالص</b></td>
                <td className="amount"><b style={{ color: pl.netProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(pl.netProfit)}</b></td></tr>
            </tbody>
          </table>
          <h2 style={{ marginTop: 14 }}>تفکیک هزینه‌ها</h2>
          <table className="data">
            <thead><tr><th>دسته هزینه</th><th>مبلغ</th></tr></thead>
            <tbody>
              {pl.expenseByCategory.map(c => (
                <tr key={c.category}><td>{c.category}</td><td className="amount ex">{money(c.amount)}</td></tr>
              ))}
              {pl.expenseByCategory.length === 0 && <tr><td colSpan="2" className="empty">هزینه‌ای نیست</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>تحلیل کالاها (پرفروش / کم‌فروش)</h2>
          <div className="row" style={{ gridTemplateColumns: 'auto 1fr', alignItems: 'center', marginBottom: 6, fontSize: 12, color: 'var(--muted)' }}>
            <span>مرتب‌سازی:</span>
          </div>
          <table className="data">
            <thead><tr><th>کالا</th><th>تعداد فروش</th><th>مبلغ</th></tr></thead>
            <tbody>
              {dash.topSellers.map(s => (
                <tr key={s.name}><td>{s.name}</td><td className="amount">{faNumNoSep(s.qty)}</td><td className="amount in">{money(s.amount)}</td></tr>
              ))}
              {dash.topSellers.length === 0 && <tr><td colSpan="3" className="empty">فروشی ثبت نشده</td></tr>}
            </tbody>
          </table>
          <h2 style={{ marginTop: 14 }}>کم‌فروش‌ها</h2>
          <table className="data">
            <tbody>
              {dash.lowSellers.slice(0, 5).map(s => (
                <tr key={s.name}><td>{s.name}</td><td className="amount">{faNumNoSep(s.qty)}</td><td className="note">{money(s.amount)}</td></tr>
              ))}
              {dash.lowSellers.length === 0 && <tr><td colSpan="2" className="empty">—</td></tr>}
            </tbody>
          </table>
        </section>
      </div>

      <div className="row">
        <section className="panel">
          <h2>گزارش ماهانه</h2>
          <table className="data">
            <thead><tr><th>ماه</th><th>درآمد</th><th>هزینه</th><th>سود فروش</th></tr></thead>
            <tbody>
              {monthly.map(m => (
                <tr key={m.month}>
                  <td>{faNumNoSep(m.month)}</td>
                  <td className="amount in">{money(m.income)}</td>
                  <td className="amount ex">{money(m.expense)}</td>
                  <td className="amount prof">{money(m.profit)}</td>
                </tr>
              ))}
              {monthly.length === 0 && <tr><td colSpan="4" className="empty">—</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="panel">
          <h2>گزارش روزانه (۳۰ روز اخیر)</h2>
          <table className="data">
            <thead><tr><th>تاریخ</th><th>درآمد</th><th>هزینه</th><th>سود</th></tr></thead>
            <tbody>
              {dash.daily.map(d => (
                <tr key={d.date} style={d.date === todayStr ? { background: 'var(--green-l)' } : undefined}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatJDate(d.date)}</td>
                  <td className="amount in">{money(d.income)}</td>
                  <td className="amount ex">{money(d.expense)}</td>
                  <td className="amount prof">{money(d.profit)}</td>
                </tr>
              ))}
              {dash.daily.length === 0 && <tr><td colSpan="4" className="empty">—</td></tr>}
            </tbody>
          </table>
        </section>
      </div>

      <section className="panel">
        <h2>⚠️ هشدار انبار (کم‌موجود)</h2>
        <table className="data">
          <thead><tr><th>کالا</th><th>موجودی</th><th>حداقل</th></tr></thead>
          <tbody>
            {dash.lowStock.map(l => (
              <tr key={l.id}><td>{l.name}</td>
                <td className="amount ex">{faNumNoSep(l.stock)} {l.unit}</td>
                <td className="note">{faNumNoSep(l.minStock)}</td></tr>
            ))}
            {dash.lowStock.length === 0 && <tr><td colSpan="3" className="empty">موجودی همه کالاها بالای حد هشدار است ✅</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <p className="note">
          خروجی PDF: از منوی مرورگر Print (Ctrl+P) و «Save as PDF» استفاده کنید — این صفحه برای چاپ بهینه شده است.
        </p>
      </section>
    </main>
  );
}