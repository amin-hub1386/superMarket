import { useEffect, useState } from 'react';
import { api } from '../api.js';
import JalaliDatePicker from '../components/JalaliDatePicker.jsx';
import { toast } from '../components/Toast.jsx';
import { formatJDate, faNum, faNumNoSep, money, normalizeDigits, todayJ, jToStr } from '../utils/jalali.js';

export default function Employees() {
  const [loading, setLoading] = useState(true);
  const [employees, setEmployees] = useState([]);
  const [salaries, setSalaries] = useState([]);

  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [salary, setSalary] = useState('');
  const [payDate, setPayDate] = useState(todayJ());
  const [payEmp, setPayEmp] = useState('');
  const [payAmount, setPayAmount] = useState('');

  async function refresh() {
    try {
      const [e, s] = await Promise.all([api.employees(), api.salaries()]);
      setEmployees(e); setSalaries(s);
    } catch (err) { toast(err.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  async function addEmployee(e) {
    e.preventDefault();
    if (!name.trim()) { toast('نام کارمند را وارد کنید'); return; }
    try {
      await api.createEmployee({
        name: name.trim(), role: role.trim(),
        monthlySalary: Number(normalizeDigits(salary)) || 0, active: true,
      });
      setName(''); setRole(''); setSalary('');
      await refresh();
      toast('✅ کارمند اضافه شد');
    } catch (err) { toast(err.message); }
  }

  async function paySalary() {
    if (!payEmp) { toast('کارمند را انتخاب کنید'); return; }
    const amount = Number(normalizeDigits(payAmount).replace(/[^\d]/g, ''));
    if (!amount || amount <= 0) { toast('مبلغ معتبر وارد کنید'); return; }
    try {
      await api.createSalary({
        employeeId: payEmp, amount, date: jToStr(...payDate),
        note: 'پرداخت از فرانت‌اند',
      });
      setPayAmount('');
      await refresh();
      toast('✅ حقوق پرداخت و هزینه آن ثبت شد');
    } catch (err) { toast(err.message); }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>👥 کارکنان و حقوق</h1>
          <p>مدیریت پرسنل و پرداخت حقوق (با ثبت خودکار هزینه)</p>
        </div>
      </header>

      <div className="row">
        <section className="panel">
          <h2>افزودن کارمند</h2>
          <form onSubmit={addEmployee}>
            <div className="field">
              <label>نام</label>
              <input value={name} onChange={e2 => setName(e2.target.value)} placeholder="مثلاً علی محمدی" required />
            </div>
            <div className="field">
              <label>سمت</label>
              <input value={role} onChange={e2 => setRole(e2.target.value)} placeholder="مثلاً فروشنده" />
            </div>
            <div className="field">
              <label>حقوق ماهانه (تومان)</label>
              <input value={salary} onChange={e2 => setSalary(e2.target.value)} placeholder="مثلاً ۸۰۰۰۰۰۰" inputMode="numeric" />
            </div>
            <button className="btn" type="submit">➕ افزودن</button>
          </form>
        </section>

        <section className="panel">
          <h2>پرداخت حقوق</h2>
          <div className="field">
            <label>کارمند</label>
            <select value={payEmp} onChange={e2 => {
              setPayEmp(e2.target.value);
              const emp = employees.find(x2 => x2.id === e2.target.value);
              if (emp) setPayAmount(String(emp.monthlySalary));
            }}>
              <option value="">— انتخاب —</option>
              {employees.filter(x => x.active).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>مبلغ (تومان)</label>
            <input inputMode="numeric" value={payAmount} placeholder="مثلاً ۸۰۰۰۰۰۰"
              onChange={e2 => {
                const raw = normalizeDigits(e2.target.value).replace(/[^\d]/g, '');
                setPayAmount(raw ? Number(raw).toLocaleString('en-US') : '');
              }} />
          </div>
          <div className="field">
            <label>تاریخ</label>
            <JalaliDatePicker value={payDate} onChange={setPayDate} />
          </div>
          <button className="btn green" type="button" onClick={paySalary}>💸 پرداخت و ثبت هزینه</button>
          <p className="note" style={{ marginTop: 8 }}>
            هر پرداخت، به‌صورت خودکار یک تراکنش هزینه با دسته «حقوق کارکنان» در دفاتر مالی ثبت می‌کند.
          </p>
        </section>
      </div>

      <section className="panel">
        <h2>لیست کارکنان</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead><tr><th>نام</th><th>سمت</th><th>حقوق ماهانه</th><th>مجموع پرداختی</th><th>وضعیت</th><th></th></tr></thead>
            <tbody>
              {employees.map(x => (
                <tr key={x.id}>
                  <td>{x.name}</td>
                  <td className="note">{x.role || '—'}</td>
                  <td className="amount">{money(x.monthlySalary)}</td>
                  <td className="amount ex">{money(x.totalPaid)}</td>
                  <td><span className={'badge ' + (x.active ? 'in' : 'ex')}>{x.active ? 'فعال' : 'غیرفعال'}</span></td>
                  <td>
                    <button className={x.active ? 'del' : 'csv-btn'}
                      style={x.active ? undefined : { padding: '3px 8px', fontSize: 11 }}
                      title={x.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                      onClick={async () => {
                        if (x.active && !confirm(`«${x.name}» غیرفعال شود؟ سابقه حقوق حفظ می‌شود.`)) return;
                        try {
                          await api.updateEmployee(x.id, { active: !x.active });
                          await refresh();
                          toast(x.active ? 'کارمند غیرفعال شد' : '✅ کارمند فعال شد');
                        } catch (e2) { toast(e2.message); }
                      }}>
                      {x.active ? '🚫' : 'بازگردانی'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {employees.length === 0 && <div className="empty">هنوز کارمندی ثبت نشده است.</div>}
      </section>

      <section className="panel">
        <h2>تاریخچه پرداخت‌ها</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead><tr><th>تاریخ</th><th>کارمند</th><th>مبلغ</th><th>توضیح</th></tr></thead>
            <tbody>
              {salaries.map(p => (
                <tr key={p.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatJDate(p.date)}</td>
                  <td>{p.employeeName}</td>
                  <td className="amount ex">{money(p.amount)}</td>
                  <td className="note">{p.note || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {salaries.length === 0 && <div className="empty">پرداختی ثبت نشده است.</div>}
      </section>
    </main>
  );
}