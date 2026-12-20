import { useSyncExternalStore } from 'react'

const CART_KEY = 'platform_cart_v1'
const listeners = new Set()

function loadCart() {
  if (typeof window === 'undefined') return []
  try {
    const raw = JSON.parse(window.localStorage.getItem(CART_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((item) => item && item.productId && item.storeId && Number(item.price) > 0)
      .map((item) => ({
        productId: String(item.productId),
        storeId: String(item.storeId),
        storeName: String(item.storeName || 'فروشگاه'),
        name: String(item.name || 'محصول'),
        price: Number(item.price),
        unit: String(item.unit || 'عدد'),
        imageUrl: String(item.imageUrl || ''),
        icon: String(item.icon || '🛒'),
        quantity: Number(item.quantity) > 0 ? Math.round(Number(item.quantity) * 1000) / 1000 : 1,
      }))
  } catch {
    return []
  }
}

let cart = loadCart()

function emit() {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cart))
    } catch {
      // ذخیره‌سازی محلی در دسترس نیست؛ سبد در حافظه ادامه می‌دهد
    }
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return cart
}

export function useCart() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function stepForUnit(unit) {
  return ['کیلوگرم', 'گرم', 'لیتر'].includes(unit) ? 0.5 : 1
}

export function roundQty(value) {
  return Math.round(Number(value) * 1000) / 1000
}

export function addToCart(product, store, quantity = 1) {
  const qty = roundQty(quantity)
  if (!product?.id || !store?.id || !(qty > 0)) return
  const existing = cart.find((item) => item.productId === product.id)
  if (existing) {
    const nextQty = Math.min(9999, roundQty(existing.quantity + qty))
    cart = cart.map((item) =>
      item.productId === product.id
        ? {
            ...item,
            name: product.name,
            price: product.price,
            unit: product.unit,
            imageUrl: product.imageUrl || '',
            icon: product.category?.icon || '🛒',
            storeName: store.name,
            quantity: nextQty,
          }
        : item
    )
  } else {
    cart = [
      ...cart,
      {
        productId: product.id,
        storeId: store.id,
        storeName: store.name,
        name: product.name,
        price: product.price,
        unit: product.unit,
        imageUrl: product.imageUrl || '',
        icon: product.category?.icon || '🛒',
        quantity: Math.min(9999, qty),
      },
    ]
  }
  emit()
}

export function setCartQty(productId, quantity) {
  const qty = roundQty(quantity)
  if (!Number.isFinite(qty) || qty <= 0) {
    removeFromCart(productId)
    return
  }
  cart = cart.map((item) =>
    item.productId === productId
      ? { ...item, quantity: Math.min(9999, qty) }
      : item
  )
  emit()
}

export function removeFromCart(productId) {
  cart = cart.filter((item) => item.productId !== productId)
  emit()
}

export function clearCart() {
  cart = []
  emit()
}

export function cartSubtotal(items = cart) {
  return items.reduce((sum, item) => sum + Math.round(item.price * item.quantity), 0)
}

export function groupCartByStore(items = cart) {
  const groups = new Map()
  items.forEach((item) => {
    if (!groups.has(item.storeId)) {
      groups.set(item.storeId, {
        storeId: item.storeId,
        storeName: item.storeName,
        items: [],
      })
    }
    groups.get(item.storeId).items.push(item)
  })
  return [...groups.values()]
}
