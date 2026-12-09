import { db, getAllSettings } from '../db'
import { supabase } from '../lib/supabase'
import { triggerOrderPush } from './webPush'

export const SELF_SERVICE_STATUS = {
  pending: { label: 'Menunggu Konfirmasi', color: '#f59e0b', step: 1 },
  preparing: { label: 'Sedang Diseduh ☕', color: '#0097b2', step: 2 },
  ready: { label: 'Siap Diambil! ✨', color: '#10b981', step: 3 },
  completed: { label: 'Selesai', color: '#64748b', step: 4 },
  canceled: { label: 'Dibatalkan', color: '#ef4444', step: 0 },
}

export function getStoreCode() {
  const params = new URLSearchParams(window.location.search)
  const fromUrl = params.get('store')
  if (fromUrl) return fromUrl.trim().toLowerCase()

  try {
    const lic = JSON.parse(localStorage.getItem('bestari_license') || '{}')
    if (lic.key) {
      return lic.key.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || 'naqano'
    }
  } catch {
    // ignore
  }
  return 'naqano'
}

export function generateOrderCode() {
  const rand = Math.floor(1000 + Math.random() * 9000)
  return `NQ-${rand}`
}

/**
 * Push active local Dexie menu + shop info to Supabase `public_menus`
 */
export async function syncMenuToCloud() {
  const storeCode = getStoreCode()
  const [settings, categories, products, addons] = await Promise.all([
    getAllSettings(),
    db.categories.toArray(),
    db.products.toArray(),
    db.addons.toArray(),
  ])

  const activeProducts = products.filter((p) => p.isActive !== 0)
  const activeAddons = addons.filter((a) => a.isActive !== 0)

  const payload = {
    store_code: storeCode,
    shop_name: settings.shopName || 'NAQANO Coffee',
    shop_address: settings.shopAddress || '',
    shop_logo: settings.shopLogo || '',
    qris_number: settings.qrisNumber || '',
    categories,
    products: activeProducts,
    addons: activeAddons,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase
    .from('public_menus')
    .upsert(payload, { onConflict: 'store_code' })

  if (error) {
    throw new Error(error.message)
  }

  return { storeCode, count: activeProducts.length }
}

/**
 * Fetch menu for Customer Self-Service page (/order)
 * Tries Supabase first, falls back to local Dexie DB if testing on same device.
 */
export async function fetchPublicMenu(storeCode = getStoreCode()) {
  try {
    const { data, error } = await supabase
      .from('public_menus')
      .select('*')
      .eq('store_code', storeCode)
      .maybeSingle()

    if (!error && data && Array.isArray(data.products) && data.products.length > 0) {
      return {
        source: 'cloud',
        storeCode: data.store_code,
        shopName: data.shop_name || 'NAQANO Coffee',
        shopAddress: data.shop_address || '',
        shopLogo: data.shop_logo || '',
        qrisNumber: data.qris_number || '',
        categories: data.categories || [],
        products: data.products || [],
        addons: data.addons || [],
      }
    }
  } catch {
    // Fallback to local Dexie below
  }

  const [settings, categories, products, addons] = await Promise.all([
    getAllSettings(),
    db.categories.toArray(),
    db.products.toArray(),
    db.addons.toArray(),
  ])

  return {
    source: 'local',
    storeCode,
    shopName: settings.shopName || 'NAQANO Coffee',
    shopAddress: settings.shopAddress || '',
    shopLogo: settings.shopLogo || '',
    qrisNumber: settings.qrisNumber || '',
    categories,
    products: products.filter((p) => p.isActive !== 0),
    addons: addons.filter((a) => a.isActive !== 0),
  }
}

/**
 * Submit customer self-service order to Supabase (with local Dexie fallback)
 */
export async function createSelfServiceOrder({
  storeCode,
  tableNo,
  customerName,
  notes,
  paymentMethod,
  items,
  total,
}) {
  const orderCode = generateOrderCode()
  const payload = {
    store_code: storeCode || getStoreCode(),
    order_code: orderCode,
    table_no: tableNo || 'Takeaway',
    customer_name: customerName?.trim() || 'Tamu',
    notes: notes?.trim() || '',
    payment_method: paymentMethod || 'cash',
    items,
    total,
    status: 'pending',
  }

  try {
    const { data, error } = await supabase
      .from('self_service_orders')
      .insert(payload)
      .select()
      .single()

    if (!error && data) {
      triggerOrderPush(payload.store_code, data)
      return { source: 'cloud', order: data }
    }
  } catch {
    // Fallback to local Dexie transaction
  }

  // Fallback: save directly to local Dexie queue so local testing works immediately
  const receiptNo = `${orderCode}-${Date.now().toString().slice(-4)}`
  const txId = await db.transactions.add({
    receiptNo,
    createdAt: new Date().toISOString(),
    orderType: tableNo && tableNo !== 'Takeaway' ? 'dine_in' : 'takeaway',
    platform: 'direct',
    paymentMethod: paymentMethod || 'cash',
    status: 'waiting_payment',
    customerName: `${payload.customer_name} (Meja ${payload.table_no})`,
    notes: payload.notes,
    subtotal: total,
    tax: 0,
    discount: 0,
    total,
    paidAmount: 0,
    changeAmount: 0,
  })

  if (items.length > 0) {
    await db.transactionItems.bulkAdd(
      items.map((item) => ({
        transactionId: txId,
        productId: item.productId,
        name: item.name,
        emoji: item.emoji || '☕',
        temp: item.temp || 'Ice',
        qty: item.qty,
        price: item.unitPrice,
        costPrice: item.costPrice || 0,
        selectedAddons: item.selectedAddons || [],
      }))
    )
  }

  return {
    source: 'local',
    order: {
      id: String(txId),
      ...payload,
      created_at: new Date().toISOString(),
    },
  }
}

export async function fetchActiveSelfServiceOrders(storeCode = getStoreCode()) {
  try {
    const { data, error } = await supabase
      .from('self_service_orders')
      .select('*')
      .eq('store_code', storeCode)
      .in('status', ['pending', 'preparing', 'ready'])
      .order('created_at', { ascending: false })

    if (error) return []
    return data || []
  } catch {
    return []
  }
}

export async function fetchSelfServiceOrderById(orderId) {
  if (!orderId) return null
  try {
    const { data, error } = await supabase
      .from('self_service_orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle()

    if (error) return null
    return data || null
  } catch {
    return null
  }
}

export async function appendItemsToSelfServiceOrder(existingOrder, newItems, extraTotal, extraNotes = '') {
  const mergedItems = [...(existingOrder.items || []), ...newItems]
  const newTotal = Number(existingOrder.total || 0) + Number(extraTotal || 0)
  const mergedNotes = [existingOrder.notes, extraNotes ? `[Tambahan] ${extraNotes}` : '']
    .filter(Boolean)
    .join(' | ')

  const { data, error } = await supabase
    .from('self_service_orders')
    .update({
      items: mergedItems,
      total: newTotal,
      notes: mergedNotes,
      status: 'pending',
    })
    .eq('id', existingOrder.id)
    .select()
    .single()

  if (error) throw new Error(error.message)

  if (data) {
    triggerOrderPush(data.store_code, {
      ...data,
      customer_name: `${data.customer_name} (➕ Tambahan)`,
    })
  }
  return data
}

export const PAYMENT_STATUS_META = {
  unpaid: { label: 'Belum Bayar', bg: '#fef3c7', color: '#b45309' },
  claimed_paid: { label: 'Klaim Sudah Bayar QRIS (Cek Mutasi)', bg: '#dbeafe', color: '#1d4ed8' },
  paid: { label: 'LUNAS ✓', bg: '#d1fae5', color: '#047857' },
}

export function getOrderPaymentStatus(order) {
  if (!order) return 'unpaid'
  if (order.payment_status === 'paid') return 'paid'
  if (order.payment_status === 'claimed_paid') return 'claimed_paid'
  if ((order.notes || '').includes('[QRIS_PAID_CLAIMED]')) return 'claimed_paid'
  return 'unpaid'
}

export async function claimQrisPaid(order) {
  // Try updating payment_status column first; fall back to notes tag if column not migrated yet
  const { data, error } = await supabase
    .from('self_service_orders')
    .update({ payment_status: 'claimed_paid' })
    .eq('id', order.id)
    .select()
    .single()

  if (!error && data) {
    triggerOrderPush(data.store_code, {
      ...data,
      customer_name: `${data.customer_name} (✅ Sudah Bayar QRIS)`,
    })
    return data
  }

  const taggedNotes = [order.notes, '[QRIS_PAID_CLAIMED]'].filter(Boolean).join(' ')
  const { data: fallbackData, error: fbErr } = await supabase
    .from('self_service_orders')
    .update({ notes: taggedNotes })
    .eq('id', order.id)
    .select()
    .single()

  if (fbErr) throw new Error(fbErr.message)
  if (fallbackData) {
    triggerOrderPush(fallbackData.store_code, {
      ...fallbackData,
      customer_name: `${fallbackData.customer_name} (✅ Sudah Bayar QRIS)`,
    })
  }
  return fallbackData
}

export async function updateSelfServiceOrderStatus(orderId, status, paymentStatus = null) {
  const patch = { status }
  if (paymentStatus) patch.payment_status = paymentStatus
  const { error } = await supabase
    .from('self_service_orders')
    .update(patch)
    .eq('id', orderId)

  if (error && paymentStatus) {
    // Retry without payment_status if column hasn't been added yet
    const { error: err2 } = await supabase
      .from('self_service_orders')
      .update({ status })
      .eq('id', orderId)
    if (err2) throw new Error(err2.message)
    return
  }

  if (error) throw new Error(error.message)
}

/**
 * Import a cloud Self-Service order into local Dexie POS queue/transactions
 * so Kasir can process payment (or jump straight to Barista if QRIS is verified paid).
 */
export async function importSelfServiceOrderToPos(ssOrder, isVerifiedPaid = false) {
  const receiptNo = `${ssOrder.order_code}-${Date.now().toString().slice(-4)}`
  const totalAmount = Number(ssOrder.total || 0)
  const txId = await db.transactions.add({
    receiptNo,
    createdAt: ssOrder.created_at || new Date().toISOString(),
    orderType: ssOrder.table_no && ssOrder.table_no !== 'Takeaway' ? 'dine_in' : 'takeaway',
    platform: 'direct',
    paymentMethod: ssOrder.payment_method || 'cash',
    status: isVerifiedPaid ? 'on_process' : 'waiting_payment',
    customerName: `${ssOrder.customer_name} • Meja ${ssOrder.table_no}`,
    notes: (ssOrder.notes || '').replace('[QRIS_PAID_CLAIMED]', '').trim(),
    subtotal: totalAmount,
    tax: 0,
    discount: 0,
    total: totalAmount,
    paidAmount: isVerifiedPaid ? totalAmount : 0,
    changeAmount: 0,
  })

  const items = Array.isArray(ssOrder.items) ? ssOrder.items : []
  if (items.length > 0) {
    await db.transactionItems.bulkAdd(
      items.map((item) => ({
        transactionId: txId,
        productId: item.productId || 0,
        name: item.name,
        emoji: item.emoji || '☕',
        temp: item.temp || 'Ice',
        qty: item.qty || 1,
        price: item.unitPrice || item.price || 0,
        costPrice: item.costPrice || 0,
        selectedAddons: (item.selectedAddons || []).map((a) => ({
          ...a,
          qty: a.qty || 1,
        })),
      }))
    )
  }

  await updateSelfServiceOrderStatus(
    ssOrder.id,
    'preparing',
    isVerifiedPaid ? 'paid' : null
  )
  return txId
}

export function subscribeSelfServiceOrders(storeCode, onChange) {
  try {
    const uniqueName = `ss-orders-${storeCode}-${Math.random().toString(36).slice(2, 9)}`
    const channel = supabase
      .channel(uniqueName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'self_service_orders',
          filter: `store_code=eq.${storeCode}`,
        },
        (payload) => onChange(payload)
      )
      .subscribe()

    return () => {
      try {
        supabase.removeChannel(channel)
      } catch {
        // ignore
      }
    }
  } catch {
    return () => {}
  }
}

let sharedAudioCtx = null
let audioUnlocked = false
let alarmIntervalId = null

export function unlockOrderAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume()
    }
    audioUnlocked = true
  } catch {
    // ignore
  }
}

export function playOrderChime(loud = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume()
    }
    const ctx = sharedAudioCtx
    const vol = loud ? 0.62 : 0.34
    // Loud GoFood/GrabFood merchant-style repeating alert melody
    const notes = [
      { freq: 987.77, start: 0.0, dur: 0.16 },   // B5
      { freq: 1318.51, start: 0.14, dur: 0.18 }, // E6
      { freq: 1567.98, start: 0.28, dur: 0.28 }, // G6
      { freq: 987.77, start: 0.62, dur: 0.16 },  // B5
      { freq: 1318.51, start: 0.76, dur: 0.18 }, // E6
      { freq: 1567.98, start: 0.90, dur: 0.34 }, // G6
    ]
    notes.forEach(({ freq, start, dur }) => {
      // Bright layered oscillators so it cuts through noisy café environment
      ;['triangle', 'sine'].forEach((type, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = type
        osc.frequency.setValueAtTime(idx === 0 ? freq : freq * 2, ctx.currentTime + start)
        const v = idx === 0 ? vol : vol * 0.28
        gain.gain.setValueAtTime(v, ctx.currentTime + start)
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(ctx.currentTime + start)
        osc.stop(ctx.currentTime + start + dur)
      })
    })
  } catch {
    // ignore
  }
}

export function startOrderAlarm() {
  if (alarmIntervalId) return
  const ring = () => {
    playOrderChime(true)
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([300, 120, 300])
      }
    } catch {
      // ignore
    }
  }
  ring()
  alarmIntervalId = setInterval(ring, 2600)
}

export function stopOrderAlarm() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId)
    alarmIntervalId = null
  }
}

export function isOrderAudioUnlocked() {
  return audioUnlocked
}

export async function requestOrderNotificationPermission() {
  unlockOrderAudio()
  if (typeof Notification === 'undefined') return 'unsupported'
  if (Notification.permission === 'granted') return 'granted'
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

export async function showOrderNotification(order, onClick) {
  // Vibrate on mobile phones (Android)
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([220, 100, 220])
    }
  } catch {
    // ignore
  }

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return
  }

  const totalStr = Number(order?.total || 0).toLocaleString('id-ID')
  const title = `🔔 Pesanan QR Meja ${order?.table_no || ''}`
  const options = {
    body: `${order?.customer_name || 'Tamu'} (${order?.order_code || ''}) • Rp ${totalStr}`,
    icon: '/game/assets/naqano-logo-cropped.png',
    badge: '/game/assets/naqano-logo-cropped.png',
    tag: order?.id || 'naqano-qr-order',
    vibrate: [220, 100, 220],
    requireInteraction: true,
  }

  // Mobile Android Chrome / PWA requires ServiceWorkerRegistration.showNotification
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready
      if (reg && reg.showNotification) {
        await reg.showNotification(title, options)
        return
      }
    }
  } catch {
    // Fallback to standard Notification constructor for desktop browsers
  }

  try {
    const notif = new Notification(title, options)
    notif.onclick = () => {
      window.focus()
      if (onClick) onClick()
      notif.close()
    }
  } catch {
    // ignore
  }
}
