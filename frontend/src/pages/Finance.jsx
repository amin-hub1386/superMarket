import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api.js';
import JalaliDatePicker from '../components/JalaliDatePicker.jsx';
import { toast } from '../components/Toast.jsx';
import {
  JMONTHS, JWDAYS_SHORT, JWDAYS_LONG, g2j, jToStr, todayJ,
  formatJDate, faNum, faNumNoSep, money, normalizeDigits,
} from '../utils/jalali.js';

export default function Finance() {
  const [loading, setLoading] = useState(true);
  const [txs, setTxs] = useState([]);
  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [parties, setParties] = useState([]);

  const [today] = useState(todayJ());
  const [currentDate, setCurrentDate] = useState(todayJ());
  const [mode, setMode] = useState('sale');
  const [cart, setCart] = useState([]);
  const [cartPid, setCartPid] = useState('');
  const [cartQty, setCartQty] = useState(1);
  const [payMethod, setPayMethod] = useState('فروش نقدی');
  const [expAmount, setExpAmount] = useState('');
  const [expCat, setExpCat] = useState('خرید کالا');
  const [txNote, setTxNote] = useState('');
  const [accId, setAccId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState('cash');
  const [accOpen, setAccOpen] = useState('');
  const [pName, setPName] = useState('');
  const [pPhone, setPPhone] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [search, setSearch] = useState('');

  async function refresh() {
    try {
      const [t, p, s, a, pa] = await Promise.all([
        api.transactions(), api.products(), api.stats(),
        api.accounts(), api.parties(),
      ]);
      setTxs(t); setProducts(p); setStats(s);
      setAccounts(a); setParties(pa);
    } catch (e) { toast(e.message); }
  }

  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  /* ---------- today label ---------- */
  const todayLabel = useMemo(() => {
    const d = new Date();
    const wd = JWDAYS_LONG[(d.getDay() + 1) % 7];
    return `${wd}، ${faNumNoSep(today[2])} ${JMONTHS[today[1] - 1]} ${faNumNoSep(today[0])}`;
  }, [today]);

  /* ---------- cart ---------- */
  function addToCart() {
    if (!cartPid) { toast('محصول را انتخاب کنید'); return; }
    const p = products.find(x => x.id === cartPid);
    if (!p) return;
    const qty = Math.max(1, Number(normalizeDigits(cartQty)) || 1);
    if (p.stock < qty) { toast(`موجودی کافی نیست (${faNumNoSep(p.stock)} ${p.unit})`); return; }
    setCart(prev => {
      const ex = prev.find(c => c.productId === cartPid);
      if (ex) {
        if (ex.qty + qty > p.stock) { toast('مجموع تعداد بیشتر از موجودی است'); return prev; }
        return prev.map(c => c.productId === cartPid ? { ...c, qty: c.qty + qty } : c);
      }
      return [...prev, { productId: cartPid, qty }];
    });
    setCartQty(1); setCartPid('');
  }

  function setQty(idx, q) {
    const c = cart[idx];
    const p = products.find(x => x.id === c.productId);
    if (!p) return;
    const nq = Math.max(1, Number(normalizeDigits(q)) || 1);
    if (nq > p.stock) { toast('موجودی کافی نیست'); return; }
    setCart(prev => prev.map((x, i) => i === idx ? { ...x, qty: nq } : x));
  }

  const cartTotal = cart.reduce((s, c) => {
    const p = products.find(x => x.id === c.productId);
    return s + (p ? p.sellPrice * c.qty : 0);
  }, 0);
  const cartCost = cart.reduce((s, c) => {
    const p = products.find(x => x.id === c.productId);
    return s + (p ? p.buyPrice * c.qty : 0);
  }, 0);
  const cartProfit = cartTotal - cartCost;

  /* ---------- submit ---------- */
  async function submit() {
    const date = jToStr(...currentDate)
    const mkPayload = () => {
      if (mode === 'sale') {
        return { type: 'income', date, category: payMethod, note: txNote.trim(),
                 accountId: accId || null, partyId: partyId || null, items: cart }
      }
      const amount = Number(normalizeDigits(expAmount).replace(/[^\d]/g, ''))
      return { type: 'expense', date, category: expCat, note: txNote.trim(), amount,
               accountId: accId || null, partyId: partyId || null }
    }
    try {
      if (mode === 'sale' && cart.length === 0) { toast('سبد خالی است'); return }
      if (mode === 'expense') {
        const amount = Number(normalizeDigits(expAmount).replace(/[^\d]/g, ''))
        if (!amount || amount <= 0) { toast('مبلغ معتبر وارد کنید'); return }
      }
      let confirmDup = false
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await api.createTransaction(mkPayload(), confirmDup)
          break
        } catch (e) {
          if (e instanceof ApiError && e.message.includes('تکراری') && !confirmDup) {
            if (confirm('⚠️ این تراکنش ظاهراً تکراری است (مشابه‌اش همین الان ثبت شده).\nمطمئنید دوباره ثبت می‌کنید؟')) {
              confirmDup = true
              continue
            }
          }
          throw e
        }
      }
      if (mode === 'sale') { setCart([]); setTxNote(''); setPartyId(''); toast(`✅ فروش ثبت شد (سود: ${money(cartProfit)})`) }
      else { setExpAmount(''); setTxNote(''); toast('✅ هزینه ثبت شد') }
      await refresh()
    } catch (e) { toast(e.message) }
  }

  async function delTx(id) {
    try {
      await api.deleteTransaction(id);
      await refresh();
      toast('🗑 تراکنش حذف شد و به انبار برگشت');
    } catch (e) { toast(e.message); }
  }

  async function clearAll() {
    if (txs.length === 0) { toast('لیست خالی است'); return; }
    if (!confirm('همه تراکنش‌ها حذف شوند؟\nتوجه: موجودی انبار بازنمی‌گردد.')) return;
    try {
      await api.clearTransactions();
      await refresh();
      toast('همه تراکنش‌ها پاک شد');
    } catch (e) { toast(e.message); }
  }

  /* ---------- chart (۷ روز اخیر) ---------- */
  const chartDays = useMemo(() => {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now); d.setDate(d.getDate() - i);
      const key = jToStr(...g2j(d.getFullYear(), d.getMonth() + 1, d.getDate()));
      let inc = 0, exp = 0;
      txs.forEach(t => { if (t.date === key) t.type === 'income' ? inc += t.amount : exp += t.amount; });
      days.push({ inc, exp, wd: JWDAYS_SHORT[(d.getDay() + 1) % 7] });
    }
    return days;
  }, [txs]);
  const chartMax = Math.max(1, ...chartDays.map(x => Math.max(x.inc, x.exp)));

  /* ---------- filtered list ---------- */
  const filtered = useMemo(() => {
    let list = txs.slice();
    const t = todayJ();
    const todayStr = jToStr(t[0], t[1], t[2]);
    if (dateFilter === 'today') list = list.filter(x => x.date === todayStr);
    else if (dateFilter === 'week') {
      const d = new Date(); d.setDate(d.getDate() - 6);
      const s = jToStr(...g2j(d.getFullYear(), d.getMonth() + 1, d.getDate()));
      list = list.filter(x => x.date >= s && x.date <= todayStr);
    } else if (dateFilter === 'month') {
      const s = jToStr(t[0], t[1], 1);
      list = list.filter(x => x.date >= s && x.date <= todayStr);
    }
    if (filterType !== 'all') list = list.filter(x => x.type === filterType);
    if (search.trim()) {
      const q = search.trim();
      list = list.filter(x =>
        (x.note || '').includes(q) || (x.category || '').includes(q) ||
        (x.items || []).some(i => i.name.includes(q)));
    }
    return list.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  }, [txs, dateFilter, filterType, search]);

  /* ---------- CSV ---------- */
  function exportCsv() {
    if (filtered.length === 0) { toast('داده‌ای برای خروجی نیست'); return; }
    const rows = [['تاریخ', 'نوع', 'دسته', 'توضیحات', 'مبلغ', 'هزینه کالا', 'سود', 'اقلام']];
    filtered.forEach(t => {
      const [y, m, d] = t.date.split('-');
      rows.push([
        `${y}/${m}/${d}`, t.type === 'income' ? 'فروش' : 'هزینه',
        t.category || '', t.note || '', t.amount, t.cost || 0,
        t.type === 'income' ? (t.profit || 0) : 0,
        (t.items || []).map(i => `${i.name}×${i.qty}`).join(' + '),
      ]);
    });
    const csv = '\uFEFF' + rows.map(r => r.map(c => {
      const s = String(c);
      return /[,"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast(`✅ فایل CSV دانلود شد (${faNumNoSep(filtered.length)} ردیف)`);
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>🛒 مدیریت مالی سوپرمارکت</h1>
          <p>فروش، هزینه، سود و انبار در یک نگاه</p>
        </div>
        <div className="today">{todayLabel}</div>
      </header>

      <section className="stats">
        <div className="stat bal"><div className="ico">💰</div><div className="lbl">موجودی کل</div>
          <div className="val" style={{ color: stats.balance < 0 ? 'var(--red)' : 'var(--brand)' }}>{money(stats.balance)}</div></div>
        <div className="stat inc"><div className="ico">📈</div><div className="lbl">کل درآمد</div>
          <div className="val">{money(stats.income)}</div></div>
        <div className="stat exp"><div className="ico">📉</div><div className="lbl">کل هزینه</div>
          <div className="val">{money(stats.expense)}</div></div>
        <div className="stat prof"><div className="ico">💎</div><div className="lbl">سود فروش</div>
          <div className="val" style={{ color: stats.profit < 0 ? 'var(--red)' : 'var(--amber)' }}>{money(stats.profit)}</div></div>
      </section>

      <div className="row">
        <section className="panel">
          <h2>ثبت تراکنش</h2>
          <div className="mode-toggle">
            <button type="button" className={mode === 'sale' ? 'active-sale' : ''} onClick={() => setMode('sale')}>🛒 فروش</button>
            <button type="button" className={mode === 'expense' ? 'active-exp' : ''} onClick={() => setMode('expense')}>💸 هزینه</button>
          </div>

          {mode === 'sale' && (
            <div>
              <div className="cart-add-row">
                <select value={cartPid} onChange={e => setCartPid(e.target.value)}>
                  <option value="">— انتخاب محصول —</option>
                  {products.map(p => (
                    <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                      {p.name} — {faNum(p.sellPrice)} ت — موجودی: {p.stock > 0 ? `${faNumNoSep(p.stock)} ${p.unit}` : 'ناموجود'}
                    </option>
                  ))}
                </select>
                <input type="number" min="1" value={cartQty} onChange={e => setCartQty(e.target.value)} placeholder="تعداد" />
                <button type="button" onClick={addToCart}>➕</button>
              </div>

              <table className="cart-table">
                <thead><tr><th>محصول</th><th>تعداد</th><th>قیمت</th><th>جمع</th><th></th></tr></thead>
                <tbody>
                  {cart.length === 0
                    ? <tr><td colSpan="5" className="cart-empty">سبد خالی است</td></tr>
                    : cart.map((c, idx) => {
                      const p = products.find(x => x.id === c.productId);
                      if (!p) return null;
                      return (
                        <tr key={c.productId}>
                          <td>{p.name}</td>
                          <td><input type="number" min="1" value={c.qty} style={{ width: 60, padding: '4px 6px', fontSize: 12 }}
                            onChange={e => setQty(idx, e.target.value)} /></td>
                          <td className="amount">{faNum(p.sellPrice)}</td>
                          <td className="amount">{faNum(p.sellPrice * c.qty)}</td>
                          <td><button className="del" onClick={() => setCart(prev => prev.filter((_, i) => i !== idx))}>✕</button></td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>

              <div className="cart-totals">
                <span>جمع: <b>{money(cartTotal)}</b></span>
                <span>هزینه کالا: <b>{money(cartCost)}</b></span>
                <span>سود: <b style={{ color: cartProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(cartProfit)}</b></span>
              </div>

              <div className="field">
                <label>روش پرداخت</label>
                <select value={payMethod} onChange={e => setPayMethod(e.target.value)}>
                  <option value="فروش نقدی">نقدی</option>
                  <option value="فروش کارتی">کارتی</option>
                  <option value="فروش آنلاین">آنلاین</option>
                </select>
              </div>

              <div className="field">
                <label>صندوق / حساب</label>
                <select value={accId} onChange={e => setAccId(e.target.value)}>
                  <option value="">— بدون حساب —</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.name} ({a.type === 'cash' ? 'نقدی' : 'بانکی'})</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>طرف حساب (بدهکار / نسیه)</label>
                <select value={partyId} onChange={e => setPartyId(e.target.value)}>
                  <option value="">— نقدی / بدون طرف حساب —</option>
                  {parties.map(pa => (
                    <option key={pa.id} value={pa.id}>{pa.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {mode === 'expense' && (
            <div>
              <div className="field">
                <label>مبلغ (تومان)</label>
                <input inputMode="numeric" value={expAmount} placeholder="مثلاً ۲۵۰,۰۰۰"
                  onChange={e => {
                    const raw = normalizeDigits(e.target.value).replace(/[^\d]/g, '');
                    setExpAmount(raw ? Number(raw).toLocaleString('en-US') : '');
                  }} />
              </div>
              <div className="field">
                <label>دسته‌بندی</label>
                <select value={expCat} onChange={e => setExpCat(e.target.value)}>
                  <option>خرید کالا</option><option>حقوق کارکنان</option>
                  <option>اجاره</option><option>آب، برق و گاز</option>
                  <option>هزینه حمل</option><option>سایر هزینه</option>
                </select>
              </div>

              <div className="field">
                <label>پرداخت از صندوق / حساب</label>
                <select value={accId} onChange={e => setAccId(e.target.value)}>
                  <option value="">— بدون حساب —</option>
                  {accounts.map(a => (
                    <option key={a.id} value={a.id}>{a.name} ({a.type === 'cash' ? 'نقدی' : 'بانکی'})</option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>پرداخت به طرف حساب (طلبکار ما)</label>
                <select value={partyId} onChange={e => setPartyId(e.target.value)}>
                  <option value="">— بدون طرف حساب —</option>
                  {parties.map(pa => (
                    <option key={pa.id} value={pa.id}>{pa.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label>تاریخ</label>
            <JalaliDatePicker value={currentDate} onChange={setCurrentDate} />
          </div>

          <div className="field">
            <label>توضیحات (اختیاری)</label>
            <input value={txNote} onChange={e => setTxNote(e.target.value)} placeholder="مثلاً خرید شیر و ماست" autoComplete="off" />
          </div>

          <button type="button" className={'btn ' + (mode === 'sale' ? 'green' : 'red')} onClick={submit}>
            {mode === 'sale' ? 'ثبت فروش' : 'ثبت هزینه'}
          </button>
        </section>

        <section className="panel">
          <h2>۷ روز اخیر</h2>
          <div className="chart">
            {chartDays.map((d, i) => (
              <div className="day" key={i}>
                <div className="bars">
                  <div className="bar inc" style={{ height: `${d.inc / chartMax * 100}%` }} title={`درآمد: ${money(d.inc)}`}></div>
                  <div className="bar exp" style={{ height: `${d.exp / chartMax * 100}%` }} title={`هزینه: ${money(d.exp)}`}></div>
                </div>
                <small>{d.wd}</small>
              </div>
            ))}
          </div>
          <div className="legend">
            <span><i className="dot g"></i> درآمد</span>
            <span><i className="dot r"></i> هزینه</span>
          </div>
        </section>
      </div>

      <section className="panel">
        <h2>لیست تراکنش‌ها</h2>
        <div className="table-head">
          <div className="filter-btns">
            {[['all', 'همه'], ['today', 'امروز'], ['week', '۷ روز'], ['month', 'این ماه']].map(([f, label]) => (
              <button key={f} type="button" className={dateFilter === f ? 'active' : ''} onClick={() => setDateFilter(f)}>{label}</button>
            ))}
          </div>
          <select value={filterType} onChange={e => setFilterType(e.target.value)}>
            <option value="all">همه انواع</option>
            <option value="income">فقط فروش</option>
            <option value="expense">فقط هزینه</option>
          </select>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="جستجو..." />
          <button className="csv-btn" onClick={exportCsv}>📥 CSV</button>
          <button className="danger-btn" onClick={clearAll}>پاک کردن همه</button>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead>
              <tr><th>تاریخ</th><th>نوع</th><th>دسته</th><th>توضیحات</th><th>مبلغ</th><th>سود</th><th></th></tr>
            </thead>
            <tbody>
              {filtered.map(t => {
                const isIn = t.type === 'income';
                return (
                  <tr key={t.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatJDate(t.date)}</td>
                    <td><span className={'badge ' + (isIn ? 'in' : 'ex')}>{isIn ? 'فروش' : 'هزینه'}</span></td>
                    <td>{t.category || '—'}</td>
                    <td className="note">
                      {t.note || '—'}
                      {t.items && t.items.length > 0 && (
                        <div className="items-line">{t.items.map(i => `${i.name}×${faNumNoSep(i.qty)}`).join('، ')}</div>
                      )}
                    </td>
                    <td className={'amount ' + (isIn ? 'in' : 'ex')}>{isIn ? '+' : '−'} {money(t.amount)}</td>
                    {isIn
                      ? <td className="amount prof">{money(t.profit || 0)}</td>
                      : <td className="amount" style={{ color: 'var(--muted)' }}>—</td>}
                    <td><button className="del" title="حذف" onClick={() => delTx(t.id)}>✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="empty">{txs.length === 0 ? 'هنوز تراکنشی ثبت نشده است.' : 'تراکنشی با این فیلتر پیدا نشد.'}</div>
        )}
      </section>

      {/* مرحله ۱ — صندوق‌ها و طرف‌حساب‌ها */}
      <div className="row">
        <section className="panel">
          <h2>💰 صندوق‌ها و حساب‌های بانکی</h2>
          <div className="cart-add-row">
            <input placeholder="نام (مثلاً صندوق نقدی)" value={accName} onChange={e => setAccName(e.target.value)} style={{ flex: 2 }} />
            <select value={accType} onChange={e => setAccType(e.target.value)} style={{ flex: 1 }}>
              <option value="cash">نقدی</option>
              <option value="bank">بانکی</option>
            </select>
            <input placeholder="مانده اولیه" inputMode="numeric" value={accOpen} onChange={e => {
              const raw = normalizeDigits(e.target.value).replace(/[^\d-]/g, '');
              setAccOpen(raw);
            }} style={{ flex: 1 }} />
            <button onClick={async () => {
              if (!accName.trim()) { toast('نام حساب را وارد کنید'); return; }
              try {
                await api.createAccount({ name: accName.trim(), type: accType, openingBalance: Number(normalizeDigits(accOpen)) || 0 });
                setAccName(''); setAccOpen('');
                await refresh();
                toast('✅ حساب اضافه شد');
              } catch (e2) { toast(e2.message); }
            }}>➕</button>
          </div>
          <table className="data">
            <thead><tr><th>حساب</th><th>نوع</th><th>مانده</th><th></th></tr></thead>
            <tbody>
              {accounts.map(a => (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td className="note">{a.type === 'cash' ? 'نقدی' : 'بانکی'}</td>
                  <td className="amount" style={{ color: a.balance < 0 ? 'var(--red)' : 'var(--brand)' }}>{money(a.balance)}</td>
                  <td><button className="del" onClick={() => {
                    if (!confirm(`حساب «${a.name}» حذف شود؟`)) return;
                    api.deleteAccount(a.id).then(refresh).then(() => toast('🗑 حساب حذف شد')).catch(e2 => toast(e2.message));
                  }}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {accounts.length === 0 && <div className="empty">هنوز صندوق/حسابی ثبت نشده است.</div>}
        </section>

        <section className="panel">
          <h2>👥 بدهکار / طلبکار (طرف حساب‌ها)</h2>
          <div className="cart-add-row">
            <input placeholder="نام طرف حساب" value={pName} onChange={e => setPName(e.target.value)} style={{ flex: 2 }} />
            <input placeholder="تلفن" value={pPhone} onChange={e => setPPhone(e.target.value)} style={{ flex: 1 }} />
            <button onClick={async () => {
              if (!pName.trim()) { toast('نام طرف حساب را وارد کنید'); return; }
              try {
                await api.createParty({ name: pName.trim(), phone: pPhone.trim() });
                setPName(''); setPPhone('');
                await refresh();
                toast('✅ طرف حساب اضافه شد');
              } catch (e2) { toast(e2.message); }
            }}>➕</button>
          </div>
          <table className="data">
            <thead><tr><th>طرف حساب</th><th>تلفن</th><th>مانده</th><th></th></tr></thead>
            <tbody>
              {parties.map(pa => (
                <tr key={pa.id}>
                  <td>{pa.name}</td>
                  <td className="note">{pa.phone || '—'}</td>
                  <td className="amount" title="مثبت: به ما بدهکار — منفی: ما بدهکاریم"
                    style={{ color: pa.balance >= 0 ? 'var(--green)' : 'var(--red)' }}>
                    {money(pa.balance)}</td>
                  <td><button className="del" onClick={() => {
                    if (!confirm(`«${pa.name}» حذف شود؟`)) return;
                    api.deleteParty(pa.id).then(refresh).then(() => toast('🗑 حذف شد')).catch(e2 => toast(e2.message));
                  }}>✕</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {parties.length === 0 && <div className="empty">طرف حسابی ثبت نشده است.</div>}
          <p className="note" style={{ marginTop: 8 }}>
            مانده مثبت = طرف حساب به ما بدهکار است (مثل فروش نسیه)؛ منفی = ما به او بدهکاریم (مثل پرداخت/نسیه از تأمین‌کننده).
          </p>
        </section>
      </div>
    </main>
  );
}