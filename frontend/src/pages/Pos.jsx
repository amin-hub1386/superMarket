import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api.js';
import JalaliDatePicker from '../components/JalaliDatePicker.jsx';
import { toast } from '../components/Toast.jsx';
import {
  JMONTHS, JWDAYS_LONG, todayJ, jToStr, faNum, faQty, money, normalizeDigits, toNumber,
} from '../utils/jalali.js';

export default function Pos() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [parties, setParties] = useState([]);

  const [today] = useState(todayJ());
  const [currentDate, setCurrentDate] = useState(todayJ());
  const [search, setSearch] = useState('');
  const [qty, setQty] = useState('1');
  const [cart, setCart] = useState([]);
  const [payMethod, setPayMethod] = useState('فروش نقدی');
  const [accId, setAccId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [txNote, setTxNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const searchRef = useRef(null);

  async function refresh() {
    try {
      const [p, a, pa] = await Promise.all([api.products(), api.accounts(), api.parties()]);
      setProducts(p); setAccounts(a); setParties(pa);
    } catch (e) { toast(e.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  // فقط کالاهای فعال قابل فروش هستند
  const activeProducts = useMemo(() => products.filter(p => p.active !== false), [products]);

  const todayLabel = useMemo(() => {
    const d = new Date();
    const wd = JWDAYS_LONG[(d.getDay() + 1) % 7];
    return `${wd}، ${faQty(today[2])} ${JMONTHS[today[1] - 1]} ${faQty(today[0])}`;
  }, [today]);

  const term = search.trim();
  const matches = useMemo(() => {
    if (!term) return [];
    const t = normalizeDigits(term).toLowerCase();
    return activeProducts.filter(p =>
      (p.barcode && normalizeDigits(p.barcode).includes(normalizeDigits(t))) ||
      p.name.toLowerCase().includes(term.toLowerCase())
    ).slice(0, 8);
  }, [term, activeProducts]);

  function round3(n) { return Math.round(n * 1000) / 1000; }

  function addProductToCart(p, qtyRaw) {
    if (!p) return false;
    const q = round3(toNumber(qtyRaw));
    if (!(q > 0)) { toast('تعداد معتبر وارد کنید'); return false; }
    const existing = cart.find(c => c.productId === p.id);
    const newQty = round3((existing?.qty || 0) + q);
    if (p.stock + 1e-9 < newQty) {
      toast(`موجودی ${p.name} کافی نیست (${faQty(p.stock)} ${p.unit})`);
      return false;
    }
    if (existing) {
      setCart(prev => prev.map(c => c.productId === p.id ? { ...c, qty: newQty } : c));
    } else {
      setCart(prev => [...prev, { productId: p.id, qty: q }]);
    }
    return true;
  }

  function addFromSearch() {
    if (!term) return;
    const code = normalizeDigits(term);
    const byBarcode = activeProducts.find(p => p.barcode && normalizeDigits(p.barcode) === code);
    const byName = activeProducts.find(p => p.name === term);
    const p = byBarcode || byName || (matches.length === 1 ? matches[0] : null);
    if (!p) {
      if (matches.length === 0) toast('محصولی با این بارکد / نام پیدا نشد');
      else toast('کالای دقیق‌تری جستجو کنید یا از لیست انتخاب کنید');
      return;
    }
    if (addProductToCart(p, qty)) {
      setSearch(''); setQty('1');
      searchRef.current?.focus();
    }
  }

  function pickMatch(p) {
    if (addProductToCart(p, qty)) {
      setSearch(''); setQty('1');
      searchRef.current?.focus();
    }
  }

  function setCartQty(idx, value) {
    const c = cart[idx];
    const p = products.find(x => x.id === c.productId);
    if (!p) return;
    const nq = round3(toNumber(value));
    if (!(nq > 0)) { toast('تعداد معتبر وارد کنید'); return; }
    if (p.stock + 1e-9 < nq) { toast(`موجودی کافی نیست (${faQty(p.stock)} ${p.unit})`); return; }
    setCart(prev => prev.map((x, i) => i === idx ? { ...x, qty: nq } : x));
  }

  const cartLines = useMemo(() => cart.map(c => {
    const p = products.find(x => x.id === c.productId);
    if (!p) return null;
    return {
      ...c, p,
      total: Math.round(p.sellPrice * c.qty),
      profit: Math.round((p.sellPrice - p.buyPrice) * c.qty),
    };
  }).filter(Boolean), [cart, products]);

  const cartTotal = cartLines.reduce((s, l) => s + l.total, 0);
  const cartProfit = cartLines.reduce((s, l) => s + l.profit, 0);

  async function submit() {
    if (cart.length === 0) { toast('سبد خالی است'); return; }
    const date = jToStr(...currentDate);
    const payload = {
      type: 'income', date, category: payMethod, note: txNote.trim(),
      accountId: accId || null, partyId: partyId || null,
      items: cartLines.map(l => ({ productId: l.productId, qty: l.qty })),
    };
    setSubmitting(true);
    try {
      let confirmDup = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await api.createTransaction(payload, confirmDup);
          break;
        } catch (e) {
          if (e instanceof ApiError && e.message.includes('تکراری') && !confirmDup) {
            if (confirm('⚠️ این فروش ظاهراً تکراری است (مشابه‌اش همین الان ثبت شده).\nمطمئنید دوباره ثبت می‌کنید؟')) {
              confirmDup = true;
              continue;
            }
            setSubmitting(false);
            return;
          }
          throw e;
        }
      }
      setCart([]); setTxNote(''); setPartyId('');
      toast(`✅ فروش ثبت شد (سود: ${money(cartProfit)})`);
      api.products().then(setProducts).catch(() => {});
      searchRef.current?.focus();
    } catch (e) { toast(e.message); }
    setSubmitting(false);
  }

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>🧾 صندوق فروش</h1>
          <p>بارکد را اسکن کنید یا نام کالا را جستجو کنید — فروش سریع با پشتیبانی از کالای کیلویی</p>
        </div>
        <div className="today">{todayLabel}</div>
      </header>

      <div className="row">
        <section className="panel">
          <h2>سبد فروش</h2>

          <div className="cart-add-row pos-search-row">
            <div className="pos-search-wrap">
              <input
                ref={searchRef}
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); addFromSearch(); }
                  else if (e.key === 'Escape') setSearch('');
                }}
                placeholder="اسکن بارکد یا جستجوی نام کالا… (Enter برای افزودن)"
                autoComplete="off"
                autoFocus
              />
              {term && (
                <div className="pos-results">
                  {matches.length === 0
                    ? <div className="pos-no-result">محصولی پیدا نشد</div>
                    : matches.map(p => (
                      <button type="button" key={p.id} className="pos-result" disabled={p.stock <= 0}
                        onClick={() => pickMatch(p)}>
                        <span>{p.name} {p.stock <= 0 && <em className="note">(ناموجود)</em>}</span>
                        <span className="note">
                          {faNum(p.sellPrice)} ت — موجودی {faQty(p.stock)} {p.unit}
                          {p.barcode ? ` — ${p.barcode}` : ''}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
            <input type="number" inputMode="decimal" min="0.001" step="0.001" value={qty}
              onChange={e => setQty(e.target.value)} placeholder="تعداد" style={{ flex: '0 0 80px' }}
              title="تعداد (اعشاری مجاز است؛ مثلاً ۱٫۵ کیلو)" />
            <button type="button" onClick={addFromSearch}>➕ افزودن</button>
          </div>

          <table className="cart-table">
            <thead><tr><th>محصول</th><th>تعداد</th><th>قیمت</th><th>جمع</th><th></th></tr></thead>
            <tbody>
              {cartLines.length === 0
                ? <tr><td colSpan="5" className="cart-empty">سبد خالی است — بارکد را اسکن کنید</td></tr>
                : cartLines.map((l, idx) => (
                  <tr key={l.productId}>
                    <td>{l.p.name} <span className="note">({l.p.unit})</span></td>
                    <td>
                      <input type="number" inputMode="decimal" min="0.001" step="0.001" value={l.qty}
                        style={{ width: 76, padding: '4px 6px', fontSize: 12 }}
                        onChange={e => setCartQty(idx, e.target.value)} />
                    </td>
                    <td className="amount">{faNum(l.p.sellPrice)}</td>
                    <td className="amount">{faNum(l.total)}</td>
                    <td><button className="del" title="حذف از سبد" onClick={() => setCart(prev => prev.filter((_, i) => i !== idx))}>✕</button></td>
                  </tr>
                ))}
            </tbody>
          </table>

          <div className="cart-totals">
            <span>جمع: <b>{money(cartTotal)}</b></span>
            <span>هزینه کالا: <b>{money(cartLines.reduce((s, l) => s + Math.round(l.p.buyPrice * l.qty), 0))}</b></span>
            <span>سود: <b style={{ color: cartProfit >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(cartProfit)}</b></span>
          </div>

          <button type="button" className="btn green" disabled={submitting} onClick={submit}>
            {submitting ? 'در حال ثبت…' : '✅ ثبت فروش'}
          </button>
        </section>

        <section className="panel">
          <h2>اطلاعات پرداخت</h2>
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

          <div className="field">
            <label>تاریخ</label>
            <JalaliDatePicker value={currentDate} onChange={setCurrentDate} />
          </div>

          <div className="field">
            <label>توضیحات (اختیاری)</label>
            <input value={txNote} onChange={e => setTxNote(e.target.value)} placeholder="مثلاً فروش به مشتری حضوری" autoComplete="off" />
          </div>

          <p className="note">
            با ثبت فروش، موجودی کالاها کم می‌شود و سود بر اساس قیمت خرید لحاظ می‌شود.
          </p>
        </section>
      </div>
    </main>
  );
}
