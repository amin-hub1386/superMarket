import { useEffect, useState } from 'react'
import { api } from '../api.js'

const EMPTY = { name: '', icon: '🛒', sortOrder: '0' }

export default function CategoryManager() {
  const [categories, setCategories] = useState([])
  const [form, setForm] = useState(EMPTY)
  const [editingId, setEditingId] = useState('')
  const [editForm, setEditForm] = useState({ name: '', icon: '', sortOrder: '0', active: true })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    try {
      const data = await api.adminCategories()
      setCategories(data.categories || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  function change(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function create(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    if (!form.name.trim()) {
      setError('نام دسته‌بندی را وارد کنید.')
      return
    }
    setSaving(true)
    try {
      await api.createCategory({
        name: form.name.trim(),
        icon: form.icon.trim() || '🛒',
        sortOrder: Number(form.sortOrder) || 0,
      })
      setNotice('دسته‌بندی جدید به تاکسونومی مشترک اضافه شد.')
      setForm(EMPTY)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  function startEdit(cat) {
    setEditingId(cat.id)
    setEditForm({
      name: cat.name || '',
      icon: cat.icon || '🛒',
      sortOrder: String(cat.sortOrder ?? 0),
      active: !!cat.active,
    })
    setError('')
    setNotice('')
  }

  function cancelEdit() {
    setEditingId('')
    setEditForm({ name: '', icon: '', sortOrder: '0', active: true })
  }

  async function saveEdit(catId) {
    setError('')
    setNotice('')
    if (!editForm.name.trim()) {
      setError('نام دسته‌بندی را وارد کنید.')
      return
    }
    setBusyId(catId)
    try {
      await api.updateCategory(catId, {
        name: editForm.name.trim(),
        icon: editForm.icon.trim() || '🛒',
        sortOrder: Number(editForm.sortOrder) || 0,
        active: editForm.active,
      })
      setNotice('دسته‌بندی ویرایش شد.')
      cancelEdit()
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  async function toggleActive(cat) {
    if (cat.active && cat.productCount > 0) {
      const ok = window.confirm(
        `دسته‌بندی «${cat.name}» دارای ${cat.productCount} محصول است. با غیرفعال‌سازی، این محصولات از صفحه عمومی فروشگاه‌ها پنهان می‌شوند. ادامه می‌دهید؟`
      )
      if (!ok) return
    }
    setBusyId(cat.id)
    setError('')
    setNotice('')
    try {
      await api.updateCategory(cat.id, { active: !cat.active })
      setNotice(cat.active ? 'دسته‌بندی غیرفعال شد.' : 'دسته‌بندی دوباره فعال شد.')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="catalog-layout">
      <form className="card form-card" onSubmit={create} noValidate>
        <div className="card-head">
          <h2>افزودن دسته‌بندی مشترک</h2>
          <p>دسته‌بندی‌ها توسط مدیر پلتفرم تعریف می‌شوند و همه فروشندگان از آن‌ها استفاده می‌کنند.</p>
        </div>

        {error && <div className="alert alert-error" role="alert">⛔ {error}</div>}
        {notice && <div className="alert alert-success" role="status">✅ {notice}</div>}

        <div className="form-grid">
          <div className="field field-wide">
            <label htmlFor="cat-name">نام دسته‌بندی *</label>
            <input
              id="cat-name"
              value={form.name}
              onChange={(e) => change('name', e.target.value)}
              placeholder="مثلاً لبنیات"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="cat-icon">آیکون (ایموجی)</label>
            <input
              id="cat-icon"
              value={form.icon}
              onChange={(e) => change('icon', e.target.value)}
              placeholder="🥛"
              maxLength={8}
            />
          </div>
          <div className="field">
            <label htmlFor="cat-order">ترتیب نمایش</label>
            <input
              id="cat-order"
              type="number"
              min="0"
              step="1"
              value={form.sortOrder}
              onChange={(e) => change('sortOrder', e.target.value)}
              dir="ltr"
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
          {saving ? 'در حال ذخیره…' : 'افزودن دسته‌بندی'}
        </button>
      </form>

      <section className="catalog-list">
        <div className="card catalog-list-card">
          <div className="catalog-list-head">
            <div>
              <h2>دسته‌بندی‌های پلتفرم</h2>
              <p className="section-sub">
                {categories.length.toLocaleString('fa-IR')} دسته‌بندی · غیرفعال‌سازی، دسته را از انتخاب فروشندگان و نمایش عمومی پنهان می‌کند.
              </p>
            </div>
          </div>

          {loading && <div className="empty-state">در حال دریافت دسته‌بندی‌ها…</div>}

          {!loading && categories.length === 0 && (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true">🗂️</span>
              <h3>هنوز دسته‌بندی‌ای وجود ندارد</h3>
              <p>اولین دسته‌بندی مشترک را از فرم روبه‌رو اضافه کنید.</p>
            </div>
          )}

          {!loading && categories.length > 0 && (
            <div className="category-admin-list">
              {categories.map((cat) => {
                const busy = busyId === cat.id
                const isEditing = editingId === cat.id
                return (
                  <article className={`category-admin-row${cat.active ? '' : ' inactive'}`} key={cat.id}>
                    {isEditing ? (
                      <div className="category-edit-box">
                        <div className="form-grid">
                          <div className="field">
                            <label htmlFor={`edit-name-${cat.id}`}>نام *</label>
                            <input
                              id={`edit-name-${cat.id}`}
                              value={editForm.name}
                              onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`edit-icon-${cat.id}`}>آیکون</label>
                            <input
                              id={`edit-icon-${cat.id}`}
                              value={editForm.icon}
                              maxLength={8}
                              onChange={(e) => setEditForm((p) => ({ ...p, icon: e.target.value }))}
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`edit-order-${cat.id}`}>ترتیب</label>
                            <input
                              id={`edit-order-${cat.id}`}
                              type="number"
                              min="0"
                              value={editForm.sortOrder}
                              dir="ltr"
                              onChange={(e) => setEditForm((p) => ({ ...p, sortOrder: e.target.value }))}
                            />
                          </div>
                          <div className="field category-edit-check">
                            <label className="check-card check-card-inline">
                              <input
                                type="checkbox"
                                checked={editForm.active}
                                onChange={() => setEditForm((p) => ({ ...p, active: !p.active }))}
                              />
                              <span><b>فعال باشد</b></span>
                            </label>
                          </div>
                        </div>
                        <div className="form-actions-row">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => saveEdit(cat.id)}
                          >
                            {busy ? 'در حال ذخیره…' : 'ذخیره'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={cancelEdit}>
                            انصراف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="category-admin-main">
                          <span className="category-admin-icon" aria-hidden="true">{cat.icon}</span>
                          <div>
                            <h3>{cat.name}</h3>
                            <p className="muted-text">
                              {cat.productCount.toLocaleString('fa-IR')} محصول · ترتیب {Number(cat.sortOrder).toLocaleString('fa-IR')}
                            </p>
                          </div>
                        </div>
                        <div className="category-admin-actions">
                          <span className={cat.active ? 'badge badge-approved' : 'badge badge-archived'}>
                            {cat.active ? 'فعال' : 'غیرفعال'}
                          </span>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={busy}
                            onClick={() => startEdit(cat)}
                          >
                            ویرایش
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${cat.active ? 'btn-danger-outline' : 'btn-success'}`}
                            disabled={busy}
                            onClick={() => toggleActive(cat)}
                          >
                            {busy ? '…' : cat.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                          </button>
                        </div>
                      </>
                    )}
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
