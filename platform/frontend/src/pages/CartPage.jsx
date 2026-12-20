import { cartSubtotal, groupCartByStore, removeFromCart, setCartQty, stepForUnit, useCart } from '../cart.js'
import { formatQty, formatToman } from '../utils.js'

export default function CartPage({ navigate }) {
  const cart = useCart()
  const groups = groupCartByStore(cart)
  const total = cartSubtotal(cart)

  if (cart.length === 0) {
    return (
      <div className="page">
        <div className="container">
          <div className="page-head">
            <div>
              <span className="eyebrow">سبد خرید</span>
              <h1>سبد خرید شما</h1>
            </div>
          </div>
          <div className="empty-state">
            <span className="empty-icon" aria-hidden="true">🛒</span>
            <h3>سبد خرید شما خالی است</h3>
            <p>از فروشگاه‌های تأییدشده محصول انتخاب کنید؛ می‌توانید از چند فروشگاه مختلف در یک سفارش خرید کنید.</p>
            <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
              مشاهده فروشگاه‌ها
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <div className="container">
        <div className="page-head">
          <div>
            <span className="eyebrow">سبد خرید</span>
            <h1>سبد خرید چندفروشگاهی</h1>
            <p>
              {cart.length.toLocaleString('fa-IR')} قلم کالا از {groups.length.toLocaleString('fa-IR')} فروشگاه؛
              هر فروشگاه در ثبت سفارش، سفارش فرعی مستقل با روش تحویل و پرداخت خودش خواهد داشت.
            </p>
          </div>
          <div className="page-head-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('home')}>
              + افزودن کالای بیشتر
            </button>
          </div>
        </div>

        <div className="cart-layout">
          <div className="cart-groups">
            {groups.map((group) => {
              const subtotal = cartSubtotal(group.items)
              return (
                <section className="card cart-store-card" key={group.storeId}>
                  <div className="cart-store-head">
                    <div>
                      <span className="eyebrow">سفارش فرعی فروشگاه</span>
                      <h2>🏪 {group.storeName}</h2>
                    </div>
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => navigate(`store/${group.storeId}`)}
                    >
                      مشاهده فروشگاه
                    </button>
                  </div>

                  <div className="cart-lines">
                    {group.items.map((item) => {
                      const step = stepForUnit(item.unit)
                      return (
                        <article className="cart-line" key={item.productId}>
                          <div className="cart-line-thumb" aria-hidden="true">
                            {item.imageUrl
                              ? <img src={item.imageUrl} alt="" loading="lazy" />
                              : <span>{item.icon}</span>}
                          </div>
                          <div className="cart-line-main">
                            <h3>{item.name}</h3>
                            <p className="muted-text">
                              {formatToman(item.price)} × {formatQty(item.quantity)} {item.unit}
                            </p>
                            <div className="cart-line-foot">
                              <div className="cart-stepper" aria-label={`تعداد ${item.name}`}>
                                <button
                                  type="button"
                                  className="stepper-btn"
                                  aria-label="افزایش تعداد"
                                  onClick={() => setCartQty(item.productId, item.quantity + step)}
                                >
                                  +
                                </button>
                                <span className="stepper-value">
                                  {formatQty(item.quantity)} <small>{item.unit}</small>
                                </span>
                                <button
                                  type="button"
                                  className="stepper-btn"
                                  aria-label="کاهش تعداد"
                                  onClick={() => setCartQty(item.productId, item.quantity - step)}
                                >
                                  −
                                </button>
                              </div>
                              <button
                                type="button"
                                className="link-btn danger-link"
                                onClick={() => removeFromCart(item.productId)}
                              >
                                حذف
                              </button>
                            </div>
                          </div>
                          <div className="cart-line-total">
                            <span className="muted-text">جمع</span>
                            <strong>{formatToman(Math.round(item.price * item.quantity))}</strong>
                          </div>
                        </article>
                      )
                    })}
                  </div>

                  <div className="cart-store-foot">
                    <span>جمع این فروشگاه</span>
                    <strong>{formatToman(subtotal)}</strong>
                  </div>
                </section>
              )
            })}
          </div>

          <aside className="cart-summary">
            <div className="card cart-summary-card">
              <h2>خلاصه سبد خرید</h2>
              <div className="summary-row">
                <span>تعداد اقلام</span>
                <span>{cart.length.toLocaleString('fa-IR')} قلم</span>
              </div>
              <div className="summary-row">
                <span>تعداد فروشگاه</span>
                <span>{groups.length.toLocaleString('fa-IR')} فروشگاه</span>
              </div>
              <div className="summary-row summary-total">
                <span>مبلغ کل کالاها</span>
                <strong>{formatToman(total)}</strong>
              </div>
              <p className="summary-note">
                کرایه ارسال با اسنپ محاسبه می‌شود و در جمع کالاها نمی‌آید. برای ثبت سفارش باید وارد حساب کاربری خود شوید؛
                قیمت‌ها هنگام ثبت سفارش دوباره از سرور دریافت می‌شوند.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-block btn-lg"
                onClick={() => navigate('checkout')}
              >
                ادامه و ثبت سفارش
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={() => navigate('home')}
              >
                ادامه خرید
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}
