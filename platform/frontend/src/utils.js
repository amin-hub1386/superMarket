export function formatToman(value) {
  const n = Number(value) || 0
  return `${n.toLocaleString('fa-IR')} تومان`
}

export function formatQty(value) {
  const n = Number(value) || 0
  return n.toLocaleString('fa-IR', { maximumFractionDigits: 3 })
}

export function formatDate(iso) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return '—'
  }
}
