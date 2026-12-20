import { useEffect, useState } from 'react';
import { api } from '../api.js';
import JalaliDatePicker from '../components/JalaliDatePicker.jsx';
import { toast } from '../components/Toast.jsx';
import {
  daysUntil, parseJalaliInput, formatJInput,
  faNum, faNumNoSep, faQty, money, normalizeDigits, toNumber, todayJ, jToStr,
} from '../utils/jalali.js';

const UNITS = ['عدد', 'کیلو', 'بسته', 'کارتن', 'بطری'];

export default function Inventory() {
  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState([]);
  const [showArchived, setShowArchived] = useState(false);

  // form state
  const [name, setName] = useState('');
  const [buy, setBuy] = useState('');
  const [sell, setSell] = useState('');
  const [stock, setStock] = useState('');
  const [unit, setUnit] = useState('عدد');
  const [minStock, setMinStock] = useState('5');
  const [expiry, setExpiry] = useState('');
  const [barcode, setBarcode] = useState('');

  // بارکدخوان
  const [scan, setScan] = useState('');

  // ضایعات
  const [wastePid, setWastePid] = useState('');
  const [wasteQty, setWasteQty] = useState('1');
  const [wasteReason, setWasteReason] = useState('');
  const [wasteDate, setWasteDate] = useState(todayJ());

  // انبارگردانی
  const [countDate, setCountDate] = useState(todayJ());
  const [countRows, setCountRows] = useState({});
  const [countMode, setCountMode] = useState(false);

  async function refresh() {
    try { setProducts(await api.products()); }
    catch (e) { toast(e.message); }
  }
  useEffect(() => { refresh().then(() => setLoading(false)); }, []);

  async function addProduct(e) {
    e.preventDefault();
    const b = Number(normalizeDigits(buy));
    const s = Number(normalizeDigits(sell));
    const st = toNumber(stock);
    const mn = Math.max(0, Number(normalizeDigits(minStock)) || 0);
    const parsed = expiry.trim() ? parseJalaliInput(expiry) : '';
    if (!name.trim()) { toast('نام محصول را وارد کنید'); return; }
    if (!b || b <= 0) { toast('قیمت خرید معتبر وارد کنید'); return; }
    if (!s || s <= 0) { toast('قیمت فروش معتبر وارد کنید'); return; }
    if (!Number.isFinite(st) || st < 0) { toast('موجودی معتبر وارد کنید'); return; }
    if (expiry.trim() && parsed === null) { toast('تاریخ انقضا نامعتبر (مثال: ۱۴۰۳/۰۹/۱۵)'); return; }
    try {
      await api.createProduct({
        name: name.trim(), buyPrice: b, sellPrice: s, stock: Math.round(st * 1000) / 1000,
        unit, minStock: mn, expiry: parsed || '',
        barcode: normalizeDigits(barcode).trim(),
      });
      setName(''); setBuy(''); setSell(''); setStock(''); setMinStock('5'); setExpiry(''); setBarcode('');
      await refresh();
      toast('✅ محصول به انبار اضافه شد');
    } catch (err) { toast(err.message); }
  }

  /* بارکدخوان: با اسکن یا تایپ بارکد، محصول پیدا و انتخاب می‌شود */
  function scanCode(e) {
    const code = normalizeDigits(scan.trim());
    if (!code) return;
    const p = products.find(x2 => x2.active !== false &&
      (normalizeDigits(x2.barcode || '') === code || x2.name === scan.trim()));
    if (p) {
      setWastePid(p.id);
      e.target.blur();
      toast(`✅ ${p.name} — موجودی: ${faNumNoSep(p.stock)} ${p.unit} — فروش: ${faNum(p.sellPrice)} ت`);
    } else {
      setBarcode(scan.trim()); // بارکد جدید برای فرم محصول
      toast('محصولی با این بارکد نیست — در فرم «افزودن محصول» قرار گرفت');
    }
  }

  /* ضایعات */
  async function addWaste() {
    if (!wastePid) { toast('محصول را انتخاب کنید'); return; }
    try {
      const w = await api.createWaste({
        productId: wastePid, qty: Math.round(toNumber(wasteQty) * 1000) / 1000,
        reason: wasteReason.trim(), date: jToStr(...wasteDate),
      });
      setWasteQty('1'); setWasteReason('');
      await refresh();
      toast(`🗑 ضایعات ثبت شد (${w.name}×${faNumNoSep(w.qty)})`);
    } catch (e2) { toast(e2.message); }
  }

  /* انبارگردانی */
  async function applyCount() {
    const rows = Object.entries(countRows)
      .filter(([, v]) => v !== '' && v !== null)
      .map(([pid, v]) => ({ productId: pid, counted: Math.max(0, Math.round(toNumber(v) * 1000) / 1000) }));
    if (rows.length === 0) { toast('تعداد شمارش‌شده هیچ کالایی را وارد نکرده‌اید'); return; }
    if (!confirm(`${rows.length} ردیف اعمال شود؟ موجودی با اعداد شمارش جایگزین می‌شود.`)) return;
    try {
      await api.createStockcount({ date: jToStr(...countDate), rows });
      setCountRows({});
      setCountMode(false);
      await refresh();
      toast('✅ انبارگردانی ثبت شد');
    } catch (e2) { toast(e2.message); }
  }

  async function updateProduct(p, field, value) {
    try {
      await api.updateProduct(p.id, { [field]: value });
      await refresh();
    } catch (e) { toast(e.message); }
  }

  async function archiveProduct(p) {
    if (!confirm(`محصول «${p.name}» آرشیو شود؟\n(از فروش و لیست فعال حذف می‌شود اما سابقه‌اش حفظ می‌ماند)`)) return;
    try {
      await api.updateProduct(p.id, { active: false });
      await refresh();
      toast('🗄 محصول آرشیو شد');
    } catch (e) { toast(e.message); }
  }

  async function restoreProduct(p) {
    try {
      await api.updateProduct(p.id, { active: true });
      await refresh();
      toast('✅ محصول به لیست فعال برگشت');
    } catch (e) { toast(e.message); }
  }

  /* ---------- stats (فقط کالاهای فعال) ---------- */
  const activeProducts = products.filter(p => p.active !== false);
  const visibleProducts = showArchived ? products : activeProducts;
  const inventoryValue = activeProducts.reduce((s, p) => s + p.buyPrice * p.stock, 0);
  const lowCount = activeProducts.filter(p => p.minStock > 0 && p.stock <= p.minStock).length;
  const expCount = activeProducts.filter(p => {
    const d = daysUntil(p.expiry);
    return d !== null && d <= 7;
  }).length;

  if (loading) return <div className="loading">در حال بارگذاری…</div>;

  return (
    <main className="page active">
      <header>
        <div>
          <h1>📦 انبار محصولات</h1>
          <p>مدیریت کالا، موجودی، قیمت و تاریخ انقضا</p>
        </div>
      </header>

      <section className="stats">
        <div className="stat bal"><div className="ico">📦</div><div className="lbl">تعداد محصول</div>
          <div className="val">{faNumNoSep(activeProducts.length)} قلم</div></div>
        <div className="stat inc"><div className="ico">💎</div><div className="lbl">ارزش انبار (به قیمت خرید)</div>
          <div className="val">{money(inventoryValue)}</div></div>
        <div className="stat exp"><div className="ico">⚠️</div><div className="lbl">کالاهای کم‌موجود</div>
          <div className="val" style={{ color: lowCount > 0 ? 'var(--red)' : 'var(--green)' }}>{faNumNoSep(lowCount)} قلم</div></div>
        <div className="stat prof"><div className="ico">⏰</div><div className="lbl">منقضی / نزدیک انقضا</div>
          <div className="val" style={{ color: expCount > 0 ? 'var(--amber)' : 'var(--green)' }}>{faNumNoSep(expCount)} قلم</div></div>
      </section>

      <section className="panel">
        <h2>افزودن محصول جدید</h2>
        <form onSubmit={addProduct}>
          <div className="field">
            <label>نام محصول</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً شیر پرچرب" required autoComplete="off" />
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="field">
              <label>قیمت خرید (تومان)</label>
              <input type="number" min="0" value={buy} onChange={e => setBuy(e.target.value)} placeholder="مثلاً ۲۸۰۰۰" required />
            </div>
            <div className="field">
              <label>قیمت فروش (تومان)</label>
              <input type="number" min="0" value={sell} onChange={e => setSell(e.target.value)} placeholder="مثلاً ۳۵۰۰۰" required />
            </div>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="field">
              <label>موجودی اولیه</label>
              <input type="number" min="0" value={stock} onChange={e => setStock(e.target.value)} placeholder="مثلاً ۱۰۰" required />
            </div>
            <div className="field">
              <label>واحد</label>
              <select value={unit} onChange={e => setUnit(e.target.value)}>
                {UNITS.map(u => <option key={u}>{u}</option>)}
              </select>
            </div>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="field">
              <label>حداقل موجودی (هشدار)</label>
              <input type="number" min="0" value={minStock} onChange={e => setMinStock(e.target.value)} placeholder="مثلاً ۱۰" />
            </div>
            <div className="field">
              <label>تاریخ انقضا (شمسی، اختیاری)</label>
              <input value={expiry} onChange={e => setExpiry(e.target.value)} placeholder="۱۴۰۳/۰۹/۱۵" autoComplete="off" />
            </div>
          </div>
          <div className="field">
            <label>بارکد (اختیاری)</label>
            <input value={barcode} onChange={e => setBarcode(e.target.value)} placeholder="مثلاً ۱۲۳۴۵۶۷۸۹" autoComplete="off" />
          </div>
          <button className="btn" type="submit">➕ افزودن به انبار</button>
        </form>
      </section>

      <section className="panel">
        <h2>لیست محصولات <span style={{ fontSize: 11, fontWeight: 400, color: 'var(--muted)' }}>(برای ویرایش، روی هر مقدار کلیک کنید)</span>
          <label className="note" style={{ marginRight: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 400 }}>
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)}
              style={{ width: 'auto', margin: 0 }} />
            نمایش آرشیو شده‌ها
          </label>
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <table className="data">
            <thead>
              <tr><th>نام محصول</th><th>خرید</th><th>فروش</th><th>واحد</th><th>موجودی</th><th>حداقل</th><th>انقضا</th><th>ارزش</th><th></th></tr>
            </thead>
            <tbody>
              {visibleProducts.map(p => {
                const archived = p.active === false;
                const expDays = daysUntil(p.expiry);
                let expCls = '', expTitle = '';
                if (p.expiry && expDays !== null) {
                  if (expDays < 0) { expCls = 'exp-bad'; expTitle = 'منقضی شده'; }
                  else if (expDays <= 7) { expCls = 'exp-warn'; expTitle = faNumNoSep(expDays) + ' روز مانده'; }
                  else expTitle = faNumNoSep(expDays) + ' روز مانده';
                }
                let stockCls = '';
                if (p.stock <= 0) stockCls = 'stock-low';
                else if (p.minStock > 0 && p.stock <= p.minStock) stockCls = 'stock-warn';

                return (
                  <tr key={p.id} style={archived ? { opacity: .55 } : undefined}>
                    <td>
                      <input className="pi pi-name" defaultValue={p.name} disabled={archived}
                        onBlur={e => e.target.value.trim() && e.target.value !== p.name && updateProduct(p, 'name', e.target.value.trim())} />
                      {archived && <span className="badge ex" style={{ marginRight: 4 }}>آرشیو</span>}
                    </td>
                    <td><input className="pi pi-num" type="number" min="0" defaultValue={p.buyPrice} disabled={archived} style={{ maxWidth: 90 }}
                      onBlur={e => { const v = Math.max(0, Number(normalizeDigits(e.target.value)) || 0); e.target.value = v; v !== p.buyPrice && updateProduct(p, 'buyPrice', v); }} /></td>
                    <td><input className="pi pi-num" type="number" min="0" defaultValue={p.sellPrice} disabled={archived} style={{ maxWidth: 90 }}
                      onBlur={e => { const v = Math.max(0, Number(normalizeDigits(e.target.value)) || 0); e.target.value = v; v !== p.sellPrice && updateProduct(p, 'sellPrice', v); }} /></td>
                    <td><input className="pi pi-unit" list="unitList" defaultValue={p.unit} disabled={archived} style={{ maxWidth: 70 }}
                      onBlur={e => e.target.value.trim() && e.target.value !== p.unit && updateProduct(p, 'unit', e.target.value.trim())} /></td>
                    <td><input className={`pi pi-num ${stockCls}`} type="number" inputMode="decimal" min="0" step="0.001" defaultValue={p.stock} disabled={archived} style={{ maxWidth: 80 }} title={stockCls ? 'موجودی کم' : ''}
                      onBlur={e => { const v = Math.max(0, Math.round(toNumber(e.target.value) * 1000) / 1000); e.target.value = v; v !== p.stock && updateProduct(p, 'stock', v); }} /></td>
                    <td><input className="pi pi-num" type="number" min="0" defaultValue={p.minStock} disabled={archived} style={{ maxWidth: 70 }}
                      onBlur={e => { const v = Math.max(0, Number(normalizeDigits(e.target.value)) || 0); e.target.value = v; v !== p.minStock && updateProduct(p, 'minStock', v); }} /></td>
                    <td><input className={`pi ${expCls}`} defaultValue={formatJInput(p.expiry)} disabled={archived} placeholder="—" style={{ maxWidth: 100 }} title={expTitle}
                      onBlur={e => {
                        const raw = e.target.value.trim();
                        if (!raw) { e.target.value = ''; p.expiry && updateProduct(p, 'expiry', ''); return; }
                        const parsed = parseJalaliInput(raw);
                        if (parsed === null) { toast('تاریخ نامعتبر (مثال: ۱۴۰۳/۰۹/۱۵)'); e.target.value = formatJInput(p.expiry); return; }
                        e.target.value = formatJInput(parsed);
                        parsed !== p.expiry && updateProduct(p, 'expiry', parsed);
                      }} /></td>
                    <td className="amount">{money(p.buyPrice * p.stock)}</td>
                    <td>
                      {archived
                        ? <button className="csv-btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => restoreProduct(p)}>بازگردانی</button>
                        : <button className="del" title="آرشیو" onClick={() => archiveProduct(p)}>🗄</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {visibleProducts.length === 0 && <div className="empty">{showArchived ? 'محصولی ثبت نشده است.' : 'محصول فعالی وجود ندارد.'}</div>}
        <datalist id="unitList">
          {UNITS.map(u => <option key={u} value={u} />)}
        </datalist>
      </section>

      {/* مرحله ۲ — بارکدخوان، ضایعات و انبارگردانی */}
      <div className="row">
        <section className="panel">
          <h2>🔍 بارکدخوان</h2>
          <p className="note" style={{ marginBottom: 8 }}>
            بارکد را اسکن یا تایپ کنید و Enter بزنید — محصول پیدا و برای «ضایعات» انتخاب می‌شود؛ اگر موجود نبود، برای ثبت محصول جدید آماده می‌شود.
          </p>
          <div className="cart-add-row">
            <input value={scan} onChange={e2 => setScan(e2.target.value)} style={{ flex: 2 }}
              placeholder="بارکد / نام محصول…" autoFocus
              onKeyDown={e2 => { if (e2.key === 'Enter') { e2.preventDefault(); scanCode(e2); } }} />
            <button onClick={scanCode}>🔍 جستجو</button>
          </div>
        </section>

        <section className="panel">
          <h2>🗑 ثبت ضایعات</h2>
          <div className="field">
            <label>محصول</label>
            <select value={wastePid} onChange={e2 => setWastePid(e2.target.value)}>
              <option value="">— انتخاب —</option>
              {activeProducts.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({faQty(p.stock)} {p.unit})</option>
              ))}
            </select>
          </div>
          <div className="row" style={{ gap: 10 }}>
            <div className="field">
              <label>تعداد ضایع‌شده</label>
              <input type="number" inputMode="decimal" min="0.001" step="0.001" value={wasteQty} onChange={e2 => setWasteQty(e2.target.value)} />
            </div>
            <div className="field">
              <label>تاریخ</label>
              <JalaliDatePicker value={wasteDate} onChange={setWasteDate} />
            </div>
          </div>
          <div className="field">
            <label>علت</label>
            <input value={wasteReason} onChange={e2 => setWasteReason(e2.target.value)} placeholder="مثلاً تاریخ گذشته" />
          </div>
          <button className="btn red" type="button" onClick={addWaste}>ثبت ضایعات و کاهش موجودی</button>
        </section>
      </div>

      <section className="panel">
        <h2>📋 انبارگردانی
          <button style={{ marginRight: 'auto', padding: '5px 12px', fontSize: 12,
            border: '1px solid var(--line)', borderRadius: 8, background: countMode ? 'var(--red-l)' : '#fff',
            color: countMode ? 'var(--red)' : 'var(--muted)', cursor: 'pointer', fontFamily: 'inherit' }}
            onClick={() => setCountMode(m => !m)}>
            {countMode ? 'لغو شمارش' : 'شروع شمارش'}
          </button>
        </h2>
        {countMode ? (
          <>
            <div className="field" style={{ maxWidth: 280 }}>
              <label>تاریخ انبارگردانی</label>
              <JalaliDatePicker value={countDate} onChange={setCountDate} />
            </div>
            <div style={{ overflowX: 'auto', maxHeight: 360, overflowY: 'auto' }}>
              <table className="data">
                <thead><tr><th>کالا</th><th>موجودی سیستم</th><th>شمارش واقعی</th><th>اختلاف</th></tr></thead>
                <tbody>
                  {activeProducts.map(p => {
                    const v = countRows[p.id];
                    const diff = v === '' || v === undefined ? null
                      : Math.round((Math.max(0, toNumber(v)) - p.stock) * 1000) / 1000;
                    return (
                      <tr key={p.id}>
                        <td>{p.name} <span className="note">({p.unit})</span></td>
                        <td className="amount">{faQty(p.stock)}</td>
                        <td><input type="number" inputMode="decimal" min="0" step="0.001" placeholder="—" value={v ?? ''}
                          style={{ width: 90, padding: '5px 8px' }}
                          onChange={e2 => setCountRows(prev2 => ({ ...prev2, [p.id]: e2.target.value }))} /></td>
                        <td className="amount" style={{ color: diff === null || diff === 0 ? 'var(--muted)' : diff < 0 ? 'var(--red)' : 'var(--green)' }}>
                          {diff === null || diff === 0 ? '—' : (diff > 0 ? '+' : '') + faQty(diff)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button className="btn green" type="button" style={{ marginTop: 10 }} onClick={applyCount}>
              ✅ اعمال انبارگردانی (تنظیم موجودی با شمارش)
            </button>
          </>
        ) : (
          <p className="note">
            با «شروع شمارش»، موجودی واقعی هر کالا را وارد می‌کنید؛ اختلاف‌ها محاسبه و ثبت می‌شود و موجودی سیستم با شمارش همسان می‌شود.
          </p>
        )}
      </section>
    </main>
  );
}