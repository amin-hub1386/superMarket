import { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { cartSubtotal, clearCart, groupCartByStore, useCart } from '../cart.js'
import { formatQty, formatToman } from '../utils.js'

export default function CheckoutPage({ session, navigate }) {
  const cart = useCart()
  const groups = useMemo(() => groupCartByStore(cart), [cart])
  const [stores, setStores] = useState({})
  const [storesLoading, setStoresLoading] = useState(true)
  const [storesError, setStoresError] = useState('')
  const [customer, setCustomer] = useState(() => ({
    customerName: session?.customer?.fullName || '',
    customerPhone: session?.customer?.phone || '',
    customerAddress: session?.customer?.address || '',
  }))
  const [choices, setChoices] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    api.stores()
      .then((data) => {
        if (!alive) return
        const map = {}
        for (const store of data.stores || []) map[store.id] = store
        setStores(map)
        setChoices((prev) => {
          const next = { ...prev }
          for (const group of groupCartByStore()) {
            if (next[group.storeId]) continue
            const store = map[group.storeId]
            if (!store) continue
            next[group.storeId] = {
              fulfillment: store.deliveryAvailable ? 'delivery' : 'pickup',
              paymentMethod: 'online',
            }
          }
          return next
        })
      })
      .catch((err) => {
        if (alive) setStoresError(err.message)
      })
      .finally(() => {
        if (alive) setStoresLoading(false)
      })
    return () => { alive = false }
  }, [])

  if (!session) {
    return (
      <div className="page">
        <div className="container">
          <div className="page-head">
            <div>
              <span className="eyebrow">ثبت سفارش</span>
              <h1>تکمیل سفارش چندفروشگاهی</h1>
            </div>
          </div>
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🔐</span>
            <h3>برای ثبت سفارش باید وارد حساب کاربری خود شوید</h3>
            <p>
              خرید در این پلتفرم فقط با حساب کاربری امکان‌پذیر است؛ سبد خرید شما در همین مرورگر
              نگه داشته می‌شود و پس از ورود به مسیر ثبت سفارش برمی‌گردید.
            </p>
            <div className="empty-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('login?next=checkout')}
              >
                ورود به حساب
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => navigate('register-customer?next=checkout')}
              >
                ثبت‌نام مشتری
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (cart.length === 0) {
    return (
      <div className="page">
        <div className="container">
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🧾</span>
            <h3>سبد خرید خالی است</h3>
            <p>برای ثبت سفارش ابتدا از فروشگاه‌ها محصول انتخاب کنید.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
              مشاهده فروشگاه‌ها
            </button>
          </div>
        </div>
      </div>
    )
  }

  const missingStores = groups.filter((group) => !storesLoading && !stores[group.storeId])
  const total = cartSubtotal(cart)

  let onlinePayable = 0
  let posPayable = 0
  let needsAddress = false
  for (const group of groups) {
    const choice = choices[group.storeId]
    if (!choice) continue
    const subtotal = cartSubtotal(group.items)
    if (choice.fulfillment === 'delivery') needsAddress = true
    if (choice.paymentMethod === 'pos') posPayable += subtotal
    else onlinePayable += subtotal
  }

  function updateCustomer(key, value) {
    setCustomer((prev) => ({ ...prev, [key]: value }))
  }

  function choose(storeId, patch) {
    setChoices((prev) => {
      const current = prev[storeId] || { fulfillment: 'delivery', paymentMethod: 'online' }
      const next = { ...current, ...patch }
      if (next.fulfillment !== 'pickup' && next.paymentMethod === 'pos') {
        next.paymentMethod = 'online'
      }
      return { ...prev, [storeId]: next }
    })
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (missingStores.length > 0) {
      setError('برخی فروشگاه‌های سبد خرید دیگر در دسترس نیستند؛ سبد را ویرایش کنید.')
      return
    }
    if (customer.customerName.trim().length < 2) {
      setError('نام و نام خانوادگی را وارد کنید.')
      return
    }
    if (customer.customerPhone.trim().length < 10) {
      setError('شماره تماس معتبر وارد کنید.')
      return
    }
    for (const group of groups) {
      if (!choices[group.storeId]) {
        setError(`روش تحویل و پرداخت «${group.storeName}» را انتخاب کنید.`)
        return
      }
    }
    if (needsAddress && customer.customerAddress.trim().length < 5) {
      setError('نشانی کامل تحویل سفارش را برای ارسال با اسنپ وارد کنید.')
      return
    }

    const payload = {
      customerName: customer.customerName.trim(),
      customerPhone: customer.customerPhone.trim(),
      customerAddress: customer.customerAddress.trim(),
      items: cart.map((item) => ({ productId: item.productId, quantity: item.quantity })),
      suborders: groups.map((group) => ({
        storeId: group.storeId,
        fulfillment: choices[group.storeId].fulfillment,
        paymentMethod: choices[group.storeId].paymentMethod,
      })),
    }

    setSubmitting(true)
    try {
      const order = await api.createOrder(payload)
      clearCart()
      navigate(`order/${order.code}`)
    } catch (err) {
      setError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">ثبت سفارش</span>
            <h1>تکمیل سفارش چندفروشگاهی</h1>
            <p>
              سفارش به حساب کاربری شما ثبت می‌شود و به تفکیک فروشگاه به سفارش‌های فرعی تقسیم می‌شود؛
              برای هر فروشگاه روش تحویل و پرداخت را جدا انتخاب کنید.
            </p>
          </div>
          <div className="page-head-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('cart')}>
              → بازگشت به سبد
            </button>
          </div>
        </div>

        {storesError && <div className="alert alert-error" role="alert">⛔ {storesError}</div>}
        {missingStores.length > 0 && (
          <div className="alert alert-warning" role="alert">
            فروشگاه «{missingStores.map((g) => g.storeName).join('»، «')}» در حال حاضر در دسترس عمومی نیست.
            لطفاً اقلام آن را از سبد حذف کنید یا بعداً دوباره تلاش کنید.
            <div className="form-actions-row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('cart')}>
                ویرایش سبد خرید
              </button>
            </div>
          </div>
        )}
        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}

        <form className="checkout-layout" onSubmit={submit} noValidate>
          <div className="checkout-main">
            <section className="card form-card">
              <div className="card-head">
                <h2>اطلاعات خریدار</h2>
                <p>
                  سفارش به حساب «<span dir="ltr">{session.user.username}</span>» ثبت می‌شود؛
                  مشخصات زیر روی سفارش ذخیره و برای پیگیری و ارسال با اسنپ استفاده می‌شود.
                </p>
              </div>
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="co-name">نام و نام خانوادگی *</label>
                  <input
                    id="co-name"
                    value={customer.customerName}
                    onChange={(e) => updateCustomer('customerName', e.target.value)}
                    placeholder="مثلاً سارا احمدی"
                    autoComplete="name"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="co-phone">شماره تماس *</label>
                  <input
                    id="co-phone"
                    value={customer.customerPhone}
                    onChange={(e) => updateCustomer('customerPhone', e.target.value)}
                    placeholder="09121234567"
                    inputMode="tel"
                    dir="ltr"
                    autoComplete="tel"
                    required
                  />
                </div>
                <div className="field field-wide">
                  <label htmlFor="co-address">
                    نشانی تحویل {needsAddress ? '*' : '(برای ارسال با اسنپ الزامی است)'}
                  </label>
                  <textarea
                    id="co-address"
                    rows="2"
                    value={customer.customerAddress}
                    onChange={(e) => updateCustomer('customerAddress', e.target.value)}
                    placeholder="شهر، خیابان، کوچه، پلاک و واحد"
                    autoComplete="street-address"
                    required={needsAddress}
                  />
                </div>
              </div>
            </section>

            {storesLoading && <div className="card empty-state">در حال دریافت اطلاعات فروشگاه‌ها…</div>}

            {groups.map((group) => {
              const store = stores[group.storeId]
              const choice = choices[group.storeId] || {}
              const subtotal = cartSubtotal(group.items)
              return (
                <section className="card checkout-store-card" key={group.storeId}>
                  <div className="cart-store-head">
                    <div>
                      <span className="eyebrow">سفارش فرعی</span>
                      <h2>🏪 {group.storeName}</h2>
                    </div>
                    <strong>{formatToman(subtotal)}</strong>
                  </div>

                  <div className="checkout-items">
                    {group.items.map((item) => (
                      <div className="checkout-item-row" key={item.productId}>
                        <span>{item.name}</span>
                        <span className="muted-text">
                          {formatQty(item.quantity)} {item.unit} × {formatToman(item.price)}
                        </span>
                        <strong>{formatToman(Math.round(item.price * item.quantity))}</strong>
                      </div>
                    ))}
                  </div>

                  {!store ? (
                    <div className="alert alert-warning">این فروشگاه در دسترس عمومی نیست.</div>
                  ) : (
                    <>
                      <fieldset className="form-section">
                        <legend>روش تحویل</legend>
                        <div className="check-row">
                          <label className={`check-card${stateClass(choice.fulfillment === 'delivery')}`}>
                            <input
                              type="radio"
                              name={`fulfillment-${group.storeId}`}
                              checked={choice.fulfillment === 'delivery'}
                              disabled={!store.deliveryAvailable}
                              onChange={() => choose(group.storeId, { fulfillment: 'delivery' })}
                            />
                            <span>
                              <b>ارسال با اسنپ (اسنپ‌باکس)</b>
                              <small>
                                {store.deliveryAvailable
                                  ? 'ارسال توسط پیک اسنپ به نشانی شما؛ کرایه حمل توسط اسنپ محاسبه می‌شود و در مبلغ کالاها نمی‌آید'
                                  : 'برای این فروشگاه فعال نیست'}
                              </small>
                            </span>
                          </label>
                          <label className={`check-card${stateClass(choice.fulfillment === 'pickup')}`}>
                            <input
                              type="radio"
                              name={`fulfillment-${group.storeId}`}
                              checked={choice.fulfillment === 'pickup'}
                              disabled={!store.pickupAvailable}
                              onChange={() => choose(group.storeId, { fulfillment: 'pickup' })}
                            />
                            <span>
                              <b>تحویل حضوری در فروشگاه</b>
                              <small>
                                {store.pickupAvailable
                                  ? `مراجعه به ${store.address}`
                                  : 'برای این فروشگاه فعال نیست'}
                              </small>
                            </span>
                          </label>
                        </div>
                      </fieldset>

                      <fieldset className="form-section">
                        <legend>روش پرداخت این سفارش فرعی</legend>
                        <div className="check-row">
                          <label className={`check-card${stateClass(choice.paymentMethod === 'online')}`}>
                            <input
                              type="radio"
                              name={`payment-${group.storeId}`}
                              checked={choice.paymentMethod === 'online'}
                              onChange={() => choose(group.storeId, { paymentMethod: 'online' })}
                            />
                            <span>
                              <b>پرداخت آنلاین (آزمایشی)</b>
                              <small>پس از ثبت سفارش، مبلغ این فروشگاه را در صفحه پیگیری سفارش به‌صورت آزمایشی پرداخت می‌کنید.</small>
                            </span>
                          </label>
                          <label className={`check-card${stateClass(choice.paymentMethod === 'pos')}${choice.fulfillment !== 'pickup' ? ' check-disabled' : ''}`}>
                            <input
                              type="radio"
                              name={`payment-${group.storeId}`}
                              checked={choice.paymentMethod === 'pos'}
                              disabled={choice.fulfillment !== 'pickup' || !store.pickupAvailable}
                              onChange={() => choose(group.storeId, { paymentMethod: 'pos' })}
                            />
                            <span>
                              <b>پرداخت با کارتخوان در فروشگاه (POS)</b>
                              <small>
                                {choice.fulfillment === 'pickup' && store.pickupAvailable
                                  ? 'فقط برای تحویل حضوری؛ موجودی ۲۴ ساعت رزرو می‌شود و در صورت عدم پرداخت، سفارش خودکار لغو و موجودی آزاد می‌شود.'
                                  : 'فقط برای تحویل حضوری در فروشگاه قابل انتخاب است.'}
                              </small>
                            </span>
                          </label>
                        </div>
                      </fieldset>
                    </>
                  )}
                </section>
              )
            })}
          </div>

          <aside className="cart-summary">
            <div className="card cart-summary-card">
              <h2>خلاصه پرداخت</h2>
              <div className="summary-row">
                <span>مبلغ کالاها</span>
                <strong>{formatToman(total)}</strong>
              </div>
              <div className="summary-row summary-online">
                <span>پرداخت آنلاین پس از ثبت سفارش</span>
                <strong>{formatToman(onlinePayable)}</strong>
              </div>
              <div className="summary-row summary-pos">
                <span>پرداخت حضوری با کارتخوان</span>
                <strong>{formatToman(posPayable)}</strong>
              </div>
              <div className="summary-row summary-total">
                <span>مبلغ کل کالاها</span>
                <strong>{formatToman(total)}</strong>
              </div>
              <p className="summary-note">
                ارسال سفارش‌ها از طریق اسنپ انجام می‌شود؛ کرایه حمل توسط اسنپ محاسبه می‌شود و در جمع این سفارش لحاظ نمی‌شود.
                با ثبت سفارش، موجودی کالاها رزرو می‌شود و سفارش‌های پرداخت‌نشده تا ۲۴ ساعت مهلت پرداخت دارند.
              </p>
              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={submitting || storesLoading || missingStores.length > 0}
              >
                {submitting ? 'در حال ثبت سفارش…' : 'ثبت سفارش'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                disabled={submitting}
                onClick={() => navigate('cart')}
              >
                بازگشت به سبد خرید
              </button>
            </div>
          </aside>
        </form>
      </div>
    </div>
  )
}

function stateClass(active) {
  return active ? ' check-card-active' : ''
}
