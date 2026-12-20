import { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { addToCart, setCartQty, stepForUnit, useCart } from '../cart.js'
import { formatQty, formatToman } from '../utils.js'

function ProductCard({ product, store }) {
  const cart = useCart()
  const line = cart.find((item) => item.productId === product.id)
  const step = stepForUnit(product.unit)

  return (
    <article className={`product-card${product.inStock ? '' : ' product-out'}`}>
      <div className="product-thumb" aria-hidden="true">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" loading="lazy" />
        ) : (
          <span>{product.category?.icon || '🛒'}</span>
        )}
      </div>
      <div className="product-body">
        <span className="product-cat">
          {product.category?.icon} {product.category?.name}
        </span>
        <h3>{product.name}</h3>
        {product.description && <p className="product-desc">{product.description}</p>}
        <div className="product-foot">
          <strong>{formatToman(product.price)}</strong>
          <span className={`stock-pill ${product.inStock ? 'in' : 'out'}`}>
            {product.inStock ? 'موجود' : 'ناموجود'}
          </span>
        </div>
        <span className="product-unit">واحد فروش: {product.unit}</span>
        <div className="product-cart-action">
          {!product.inStock ? (
            <button type="button" className="btn btn-ghost btn-sm btn-block" disabled>
              ناموجود
            </button>
          ) : line ? (
            <div className="cart-stepper" aria-label={`تعداد ${product.name} در سبد`}>
              <button
                type="button"
                className="stepper-btn"
                aria-label="افزایش تعداد"
                onClick={() => setCartQty(product.id, line.quantity + step)}
              >
                +
              </button>
              <span className="stepper-value">
                {formatQty(line.quantity)} <small>{product.unit}</small>
              </span>
              <button
                type="button"
                className="stepper-btn"
                aria-label="کاهش تعداد"
                onClick={() => setCartQty(product.id, line.quantity - step)}
              >
                −
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm btn-block"
              onClick={() => addToCart(product, store, 1)}
            >
              🛒 افزودن به سبد
            </button>
          )}
        </div>
      </div>
    </article>
  )
}

export default function StorePage({ storeId, navigate }) {
  const [store, setStore] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const cart = useCart()
  const cartCount = cart.length

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    setStore(null)
    setCategoryId('')
    api.storeDetail(storeId)
      .then((data) => { if (alive) setStore(data) })
      .catch((err) => { if (alive) setError(err.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [storeId])

  const products = store?.products || []
  const categories = useMemo(() => {
    const map = new Map()
    products.forEach((p) => {
      if (p.category?.id && !map.has(p.category.id)) map.set(p.category.id, p.category)
    })
    return [...map.values()]
  }, [products])

  const filtered = categoryId
    ? products.filter((p) => p.category?.id === categoryId)
    : products

  const initial = (store?.name || 'ف').trim().charAt(0)

  return (
    <div className="page">
      <div className="container">
        <div className="store-topline">
          <button type="button" className="back-link" onClick={() => navigate('home')}>
            → بازگشت به فروشگاه‌ها
          </button>
          {cartCount > 0 && (
            <button type="button" className="cart-mini" onClick={() => navigate('cart')}>
              🛒 سبد خرید
              <span>{cartCount.toLocaleString('fa-IR')}</span>
            </button>
          )}
        </div>

        {loading && <div className="empty-state">در حال دریافت فروشگاه…</div>}

        {!loading && error && (
          <>
            <div className="alert alert-error" role="alert">⛔ {error}</div>
            <button type="button" className="btn btn-primary" onClick={() => navigate('home')}>
              بازگشت به صفحه اصلی
            </button>
          </>
        )}

        {!loading && !error && store && (
          <>
            <section className="store-hero">
              <div className="store-hero-avatar" aria-hidden="true">{initial}</div>
              <div className="store-hero-main">
                <span className="eyebrow">فروشگاه تأییدشده</span>
                <h1>{store.name}</h1>
                <p className="store-hero-city">📍 {store.city}</p>
                <p className="store-hero-desc">
                  {store.description || 'فروشگاه مواد غذایی محله.'}
                </p>
                <div className="store-tags">
                  {store.deliveryAvailable && <span className="chip">ارسال با اسنپ</span>}
                  {store.pickupAvailable && <span className="chip">تحویل حضوری</span>}
                  {(store.productCount ?? 0) > 0 && (
                    <span className="chip chip-count">
                      {store.productCount.toLocaleString('fa-IR')} محصول فعال
                    </span>
                  )}
                </div>
              </div>
              <div className="store-hero-meta">
                <span>👤 مسئول: {store.ownerName}</span>
                <span>📞 <span dir="ltr">{store.phone}</span></span>
                <span>🏠 {store.address}</span>
              </div>
            </section>

            <div className="catalog-head">
              <div>
                <h2>محصولات فروشگاه</h2>
                <p className="section-sub">
                  {products.length > 0
                    ? `${products.length.toLocaleString('fa-IR')} محصول فعال در دسته‌بندی‌های پلتفرم`
                    : 'هنوز محصولی برای این فروشگاه ثبت نشده است.'}
                </p>
              </div>
            </div>

            {categories.length > 0 && (
              <div className="category-chips" role="tablist" aria-label="فیلتر دسته‌بندی">
                <button
                  type="button"
                  role="tab"
                  aria-selected={categoryId === ''}
                  className={`category-chip${categoryId === '' ? ' active' : ''}`}
                  onClick={() => setCategoryId('')}
                >
                  همه
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={categoryId === cat.id}
                    className={`category-chip${categoryId === cat.id ? ' active' : ''}`}
                    onClick={() => setCategoryId(cat.id)}
                  >
                    <span aria-hidden="true">{cat.icon}</span>
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {filtered.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon" aria-hidden="true">🧺</span>
                <h3>
                  {products.length === 0
                    ? 'فروشگاه هنوز محصولی ثبت نکرده است'
                    : 'در این دسته محصولی وجود ندارد'}
                </h3>
                <p>محصولات فعال فروشگاه پس از ثبت توسط فروشنده در همین بخش نمایش داده می‌شوند.</p>
              </div>
            ) : (
              <div className="product-grid">
                {filtered.map((product) => (
                  <ProductCard key={product.id} product={product} store={store} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
