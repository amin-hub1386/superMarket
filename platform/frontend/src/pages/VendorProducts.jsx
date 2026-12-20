import { useEffect, useMemo, useState } from 'react'
import { api } from '../api.js'
import { formatQty, formatToman } from '../utils.js'

const UNITS = ['عدد', 'کیلوگرم', 'گرم', 'بسته', 'بطری', 'قوطی', 'شانه', 'لیتر', 'کارتن']

function emptyForm(categories) {
  return {
    name: '',
    categoryId: categories[0]?.id || '',
    price: '',
    unit: 'عدد',
    stock: '0',
    description: '',
    imageUrl: '',
    active: true,
  }
}

export default function VendorProducts({ storeApproved }) {
  const [categories, setCategories] = useState([])
  const [products, setProducts] = useState([])
  const [form, setForm] = useState(() => emptyForm([]))
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [search, setSearch] = useState('')
  const [filterCategory, setFilterCategory] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')

  async function loadProducts() {
    const data = await api.vendorProducts()
    setProducts(data.products || [])
  }

  useEffect(() => {
    let alive = true
    Promise.all([api.vendorProducts(), api.categories()])
      .then(([productData, categoryData]) => {
        if (!alive) return
        const cats = categoryData.categories || []
        setProducts(productData.products || [])
        setCategories(cats)
        setForm((prev) => (prev.categoryId ? prev : { ...prev, categoryId: cats[0]?.id || '' }))
      })
      .catch((err) => { if (alive) setError(err.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function resetForm() {
    setEditingId('')
    setForm(emptyForm(categories))
  }

  function startEdit(product) {
    setEditingId(product.id)
    setError('')
    setNotice('')
    setForm({
      name: product.name || '',
      categoryId: product.category?.id || '',
      price: String(product.price ?? ''),
      unit: product.unit || 'عدد',
      stock: String(product.stock ?? '0'),
      description: product.description || '',
      imageUrl: product.imageUrl || '',
      active: !!product.active,
    })
    document.getElementById('product-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    setNotice('')

    if (!form.name.trim()) {
      setError('نام محصول را وارد کنید.')
      return
    }
    if (!form.categoryId) {
      setError('دسته‌بندی محصول را انتخاب کنید.')
      return
    }
    const price = Number(form.price)
    if (!Number.isFinite(price) || price <= 0) {
      setError('قیمت باید عددی بزرگ‌تر از صفر باشد.')
      return
    }
    const stock = Number(form.stock)
    if (!Number.isFinite(stock) || stock < 0) {
      setError('موجودی باید عددی صفر یا بیشتر باشد.')
      return
    }
    if (!form.unit.trim()) {
      setError('واحد فروش را وارد کنید.')
      return
    }

    const payload = {
      name: form.name.trim(),
      categoryId: form.categoryId,
      price,
      unit: form.unit.trim(),
      stock,
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim(),
      active: form.active,
    }

    setSaving(true)
    try {
      if (editingId) {
        await api.updateProduct(editingId, payload)
        setNotice('محصول با موفقیت ویرایش شد.')
      } else {
        await api.createProduct(payload)
        setNotice('محصول جدید به کاتالوگ فروشگاه اضافه شد.')
      }
      await loadProducts()
      resetForm()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function archive(product) {
    if (!window.confirm(`محصول «${product.name}» آرشیو شود؟ از صفحه عمومی برداشته می‌شود اما حذف فیزیکی نمی‌شود.`)) return
    setBusyId(product.id)
    setError('')
    setNotice('')
    try {
      await api.archiveProduct(product.id)
      setNotice('محصول آرشیو شد و از نمایش عمومی برداشته شد.')
      if (editingId === product.id) resetForm()
      await loadProducts()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  async function restore(product) {
    setBusyId(product.id)
    setError('')
    setNotice('')
    try {
      await api.updateProduct(product.id, { active: true })
      setNotice('محصول از آرشیو بازگردانده شد و دوباره فعال است.')
      await loadProducts()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (filterCategory && p.category?.id !== filterCategory) return false
      if (statusFilter === 'active' && !p.active) return false
      if (statusFilter === 'archived' && p.active) return false
      if (q && !p.name.toLowerCase().includes(q) && !(p.description || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [products, search, filterCategory, statusFilter])

  const activeCount = products.filter((p) => p.active).length
  const archivedCount = products.length - activeCount

  return (
    <div className="catalog-layout">
      <form id="product-form" className="card form-card product-form-card" onSubmit={submit} noValidate>
        <div className="card-head">
          <h2>{editingId ? 'ویرایش محصول' : 'افزودن محصول جدید'}</h2>
          <p>کاتالوگ هر فروشگاه اختصاصی است؛ دسته‌بندی‌ها مشترک و مدیریت‌شده توسط پلتفرم‌اند.</p>
        </div>

        {!storeApproved && (
          <div className="alert alert-warning">
            فروشگاه شما هنوز تأیید نشده است؛ محصولات ذخیره می‌شوند اما تا زمان تأیید در صفحه عمومی نمایش داده نمی‌شوند.
          </div>
        )}

        {categories.length === 0 && (
          <div className="alert alert-warning">
            هنوز دسته‌بندی فعالی توسط مدیر پلتفرم تعریف نشده است؛ برای ثبت محصول باید ابتدا دسته‌بندی ایجاد شود.
          </div>
        )}

        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
        {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

        <div className="form-grid">
          <div className="field field-wide">
            <label htmlFor="prod-name">نام محصول *</label>
            <input
              id="prod-name"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="مثلاً شیر کم‌چرب ۱ لیتری"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="prod-category">دسته‌بندی *</label>
            <select
              id="prod-category"
              value={form.categoryId}
              onChange={(e) => update('categoryId', e.target.value)}
              disabled={categories.length === 0}
            >
              {categories.length === 0 && <option value="">دسته‌بندی فعالی وجود ندارد</option>}
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.icon} {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="prod-price">قیمت (تومان) *</label>
            <input
              id="prod-price"
              type="number"
              min="1"
              step="1"
              value={form.price}
              onChange={(e) => update('price', e.target.value)}
              placeholder="مثلاً 38000"
              dir="ltr"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="prod-unit">واحد فروش *</label>
            <input
              id="prod-unit"
              list="unit-options"
              value={form.unit}
              onChange={(e) => update('unit', e.target.value)}
              placeholder="عدد، کیلوگرم، بسته…"
              required
            />
            <datalist id="unit-options">
              {UNITS.map((u) => <option key={u} value={u} />)}
            </datalist>
          </div>

          <div className="field">
            <label htmlFor="prod-stock">موجودی *</label>
            <input
              id="prod-stock"
              type="number"
              min="0"
              step="0.001"
              value={form.stock}
              onChange={(e) => update('stock', e.target.value)}
              placeholder="مثلاً 12.5"
              dir="ltr"
              required
            />
          </div>

          <div className="field field-wide">
            <label htmlFor="prod-desc">توضیح محصول</label>
            <textarea
              id="prod-desc"
              rows="2"
              value={form.description}
              onChange={(e) => update('description', e.target.value)}
              placeholder="ویژگی‌ها، وزن، برند یا توضیح کوتاه"
            />
          </div>

          <div className="field field-wide">
            <label htmlFor="prod-image">نشانی تصویر محصول (اختیاری)</label>
            <input
              id="prod-image"
              value={form.imageUrl}
              onChange={(e) => update('imageUrl', e.target.value)}
              placeholder="https://example.com/image.jpg"
              dir="ltr"
            />
          </div>
        </div>

        <label className="check-card check-card-inline">
          <input
            type="checkbox"
            checked={form.active}
            onChange={() => update('active', !form.active)}
          />
          <span>
            <b>محصول فعال باشد</b>
            <small>در صورت غیرفعال بودن، محصول در صفحه عمومی فروشگاه نمایش داده نمی‌شود.</small>
          </span>
        </label>

        <div className="form-actions-row">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || categories.length === 0}
          >
            {saving ? 'در حال ذخیره…' : editingId ? 'ذخیره تغییرات محصول' : 'افزودن به کاتالوگ'}
          </button>
          {editingId && (
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={resetForm}>
              انصراف از ویرایش
            </button>
          )}
        </div>
      </form>

      <section className="catalog-list">
        <div className="card catalog-list-card">
          <div className="catalog-list-head">
            <div>
              <h2>کاتالوگ فروشگاه</h2>
              <p className="section-sub">
                {products.length.toLocaleString('fa-IR')} محصول · {activeCount.toLocaleString('fa-IR')} فعال · {archivedCount.toLocaleString('fa-IR')} آرشیو
              </p>
            </div>
          </div>

          <div className="catalog-toolbar">
            <div className="field">
              <label htmlFor="prod-search">جستجو</label>
              <input
                id="prod-search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="نام محصول…"
              />
            </div>
            <div className="field">
              <label htmlFor="filter-cat">دسته‌بندی</label>
              <select
                id="filter-cat"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="">همه دسته‌بندی‌ها</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.icon} {cat.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="filter-status">وضعیت</label>
              <select
                id="filter-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">همه</option>
                <option value="active">فعال</option>
                <option value="archived">آرشیو</option>
              </select>
            </div>
          </div>

          {loading && <div className="empty-state">در حال دریافت کاتالوگ…</div>}

          {!loading && filtered.length === 0 && (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true">📦</span>
              <h3>{products.length === 0 ? 'هنوز محصولی ثبت نشده است' : 'محصولی با این فیلترها یافت نشد'}</h3>
              <p>
                {products.length === 0
                  ? 'از فرم سمت راست، اولین محصول فروشگاه خود را اضافه کنید.'
                  : 'جستجو یا فیلترها را تغییر دهید.'}
              </p>
            </div>
          )}

          {!loading && filtered.length > 0 && (
            <div className="admin-product-list">
              {filtered.map((product) => {
                const busy = busyId === product.id
                return (
                  <article className={`admin-product-card${product.active ? '' : ' archived'}`} key={product.id}>
                    <div className="admin-product-thumb" aria-hidden="true">
                      {product.imageUrl
                        ? <img src={product.imageUrl} alt="" loading="lazy" />
                        : <span>{product.category?.icon || '🛒'}</span>}
                    </div>
                    <div className="admin-product-main">
                      <div className="admin-product-title">
                        <h3>{product.name}</h3>
                        <span className={product.active ? 'badge badge-approved' : 'badge badge-archived'}>
                          {product.active ? 'فعال' : 'آرشیو'}
                        </span>
                      </div>
                      <span className="product-cat">
                        {product.category?.icon} {product.category?.name}
                      </span>
                      <p className="product-desc">{product.description || 'بدون توضیح'}</p>
                      <div className="admin-product-meta">
                        <span>قیمت: <b>{formatToman(product.price)}</b></span>
                        <span>موجودی: {formatQty(product.stock)} {product.unit}</span>
                        {product.active && (
                          <span className={product.inStock ? 'text-green' : 'text-red'}>
                            {product.inStock ? 'موجود' : 'ناموجود'}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="admin-product-actions">
                      {product.active ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            onClick={() => startEdit(product)}
                          >
                            ویرایش
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            disabled={busy}
                            onClick={() => archive(product)}
                          >
                            {busy ? '…' : 'آرشیو'}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={busy}
                          onClick={() => restore(product)}
                        >
                          {busy ? '…' : 'بازگردانی'}
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
