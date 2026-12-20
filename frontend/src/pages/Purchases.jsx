import { useEffect, useState } from 'react';
import { api } from '../api.js';
import JalaliDatePicker from '../components/JalaliDatePicker.jsx';
import { toast } from '../components/Toast.jsx';
import { formatJDate, faNum, faNumNoSep, faQty, money, normalizeDigits, toNumber, todayJ, jToStr } from '../utils/jalali.js';

export default function Purchases() {
  const [loading, setLoading] = useState(true);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [invoices, setInvoices] = useState([]);

  const [date, setDate] = useState(todayJ());
  const [supId, setSupId] = useState('');
  const [note, setNote] = useState('');
  const [rows, setRows] = useState([{ productId: '', qty: 1, unitPrice: 0 }]);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');

  async function refresh() {
    try {
      const [s, p, i] = await Promise.all([api.suppliers(), api.products(), api.purchases()]);
      setSuppliers(s); setProducts(p); setInvoices(i);
    } catch (e) { toast(e.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  async function addSupplier() {
    if (!sName.trim()) { toast('نام تأمین‌کننده را وارد کنید'); return; }
    try {
      await api.createSupplier({ name: sName.trim(), phone: sPhone.trim() });
      setSName(''); setSPhone('');
      await refresh();
      toast('✅ تأمین‌کننده اضافه شد');
    } catch (e) { toast(e.message); }
  }

  const setRow = (i, k, v) => setRows(prev =>
    prev.map((r, idx) => idx === i ? { ...r, [k]: v } : r));

  const activeSuppliers = suppliers.filter(s => s.active !== false);
  const activeProducts = products.filter(p => p.active !== false);

  const rowTotal = r => {
    const q = Math.max(0, toNumber(r.qty));
    const p = Math.max(0, Number(normalizeDigits(r.unitPrice)) || 0);
    return Math.round(q * p);
  };
  const total = rows.reduce((s, r) => s + rowTotal(r), 0);

  async function submitPurchase() {
    const items = rows
      .filter(r => r.productId)
      .map(r => ({
        productId: r.productId,
        qty: Math.max(0.001, Math.round(toNumber(r.qty) * 1000) / 1000),
        unitPrice: Math.max(0, Number(normalizeDigits(r.unitPrice)) || 0),
      }));
    if (items.length === 0) { toast('حداقل یک کالا انتخاب کنید'); return; }
    try {
      await api.createPurchase({
        date: jToStr(...date), supplierId: supId || null,
        note: note.trim(), items,
      });
      setRows([{ productId: '', qty: 1, unitPrice: 0 }]);
      setNote('');
      await refresh();
      toast('✅ فاکتور خرید ثبت شد و موجودی افزایش یافت');
    } catch (e) { toast(e.message); }
  }

  async function delInvoice(id) {
    if (!confirm('فاکتور حذف شود؟ موجودی کالاهای آن کم می‌شود (تا سقف موجودی).')) return;
    try {
      await api.deletePurchase(id);
      await refresh();
      toast('🗑 فاکتور حذف شد');
    } catch (e) { toast(e.message); }
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>🛒 خرید و تأمین</h1>
          <p>فاکتور خرید، تأمین‌کنندگان و ورود کالا به انبار</p>
        </div>
      </header>

      <div className="row">
        <section className="panel">
          <h2>ثبت فاکتور خرید</h2>
          <div className="field">
            <label>تأمین‌کننده</label>
            <select value={supId} onChange={e => setSupId(e.target.value)}>
              <option value="">— بدون تأمین‌کننده —</option>
              {activeSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>تاریخ</label>
            <JalaliDatePicker value={date} onChange={setDate} />
          </div>

          <table className="cart-table">
            <thead><tr><th>کالا</th><th>تعداد</th><th>قیمت واحد خرید</th><th>جمع</th><th></th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td><select value={r.productId} onChange={e => setRow(i, 'productId', e.target.value)} style={{ minWidth: 130 }}>
                    <option value="">— انتخاب —</option>
                    {activeProducts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select></td>
                  <td><input type="number" inputMode="decimal" min="0.001" step="0.001" value={r.qty} onChange={e => setRow(i, 'qty', e.target.value)} style={{ width: 70 }} /></td>
                  <td><input type="number" min="0" value={r.unitPrice} onChange={e => setRow(i, 'unitPrice', e.target.value)} style={{ width: 90 }} /></td>
                  <td className="amount">{faNum(rowTotal(r))}</td>
                  <td><button className="del" onClick={() => setRows(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="cart-totals">
            <span>جمع فاکتور: <b>{money(total)}</b></span>
            <button className="btn" style={{ width: 'auto', padding: '6px 14px', fontSize: 12 }}
              onClick={() => setRows(prev => [...prev, { productId: '', qty: 1, unitPrice: 0 }])}>➕ ردیف</button>
          </div>

          <div className="field">
            <label>توضیحات</label>
            <input value={note} onChange={e => setNote(e.target.value)} placeholder="مثلاً خرید هفتگی لبنیات" />
          </div>
          <button type="button" className="btn green" onClick={submitPurchase}>ثبت فاکتور و ورود به انبار</button>
          <p className="note" style={{ marginTop: 8 }}>
            ثبت فاکتور، موجودی انبار را زیاد می‌کند، قیمت خرید کالا را به‌روز می‌کند و هزینه «خرید کالا» در دفاتر مالی ثبت می‌شود.
          </p>
        </section>

        <section className="panel">
          <h2>تأمین‌کنندگان</h2>
          <div className="cart-add-row">
            <input placeholder="نام تأمین‌کننده" value={sName} onChange={e => setSName(e.target.value)} style={{ flex: 2 }} />
            <input placeholder="تلفن" value={sPhone} onChange={e => setSPhone(e.target.value)} style={{ flex: 1 }} />
            <button onClick={addSupplier}>➕</button>
          </div>
          <table className="data">
            <thead><tr><th>نام</th><th>تلفن</th><th></th></tr></thead>
            <tbody>
              {suppliers.map(s2 => {
                const archived = s2.active === false;
                return (
                  <tr key={s2.id} style={archived ? { opacity: .55 } : undefined}>
                    <td>{s2.name} {archived && <span className="badge ex">آرشیو</span>}</td>
                    <td className="note">{s2.phone || '—'}</td>
                    <td>
                      {archived
                        ? <button className="csv-btn" style={{ padding: '3px 8px', fontSize: 11 }}
                            onClick={async () => {
                              try { await api.updateSupplier(s2.id, { active: true }); await refresh(); toast('✅ تأمین‌کننده فعال شد'); }
                              catch (e) { toast(e.message); }
                            }}>بازگردانی</button>
                        : <button className="del" title="آرشیو" onClick={async () => {
                            if (!confirm(`«${s2.name}» آرشیو شود؟ سابقه فاکتورها حفظ می‌شود.`)) return;
                            try { await api.updateSupplier(s2.id, { active: false }); await refresh(); toast('🗄 آرشیو شد'); }
                            catch (e) { toast(e.message); }
                          }}>🗄</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {suppliers.length === 0 && <div className="empty">هنوز تأمین‌کننده‌ای ثبت نشده است.</div>}
        </section>
      </div>

      <section className="panel">
        <h2>فاکتورهای خرید</h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead><tr><th>تاریخ</th><th>تأمین‌کننده</th><th>اقلام</th><th>جمع</th><th></th></tr></thead>
            <tbody>
              {invoices.map(i => (
                <tr key={i.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatJDate(i.date)}</td>
                  <td>{i.supplierName || '—'}</td>
                  <td className="note">{i.items.map(x => `${x.name}×${faQty(x.qty)}`).join('، ')}</td>
                  <td className="amount ex">{money(i.total)}</td>
                  <td><button className="del" title="حذف" onClick={() => delInvoice(i.id)}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {invoices.length === 0 && <div className="empty">هنوز فاکتوری ثبت نشده است.</div>}
      </section>
    </main>
  );
}