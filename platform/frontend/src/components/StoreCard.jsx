export default function StoreCard({ store, onOpen }) {
  const initial = (store.name || 'ف').trim().charAt(0)
  return (
    <article className="store-card">
      <div className="store-card-head">
        <div className="store-avatar" aria-hidden="true">{initial}</div>
        <div>
          <h3>{store.name}</h3>
          <p className="muted-text">{store.city}</p>
        </div>
      </div>

      <p className="store-desc">
        {store.description || 'فروشگاه مواد غذایی محله؛ اطلاعات بیشتر به‌زودی.'}
      </p>

      <div className="store-tags">
        {store.deliveryAvailable && <span className="chip">ارسال با اسنپ</span>}
        {store.pickupAvailable && <span className="chip">تحویل حضوری</span>}
        {typeof store.productCount === 'number' && (
          <span className="chip chip-count">{store.productCount.toLocaleString('fa-IR')} محصول</span>
        )}
      </div>

      <div className="store-card-foot">
        <span>📞 {store.phone}</span>
        {onOpen ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>
            مشاهده محصولات
          </button>
        ) : (
          <span className="muted-text">فروشنده تأییدشده</span>
        )}
      </div>
    </article>
  )
}
