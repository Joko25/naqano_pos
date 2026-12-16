import { db, getAllSettings } from '../db'
import { supabase } from '../lib/supabase'
import { triggerOrderPush } from './webPush'

export const SELF_SERVICE_STATUS = {
  pending: { label: 'Menunggu Konfirmasi', color: '#f59e0b', step: 1 },
  preparing: { label: 'Sedang Diseduh ☕', color: '#0097b2', step: 2 },
  ready: { label: 'Siap Diambil! ✨', color: '#10b981', step: 3 },
  delivering: { label: 'Sedang Diantar Kurir 🛵', color: '#8b5cf6', step: 3 },
  completed: { label: 'Selesai', color: '#64748b', step: 4 },
  canceled: { label: 'Dibatalkan', color: '#ef4444', step: 0 },
}

export const ORDER_MODE_LABELS = {
  dine_in: '🍽️ Dine-In',
  takeaway: '🛍️ Takeaway',
  delivery: '🛵 Delivery',
}

/**
 * Haversine distance calculation in kilometers (rounded to 2 decimals)
 */
export function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if (
    lat1 == null ||
    lng1 == null ||
    lat2 == null ||
    lng2 == null ||
    Number.isNaN(Number(lat1)) ||
    Number.isNaN(Number(lat2))
  ) {
    return null
  }
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c * 100) / 100
}

/**
 * Calculate delivery fee using store config (default: < 3 KM is FREE!)
 */
export function computeDeliveryFee(distanceKm, menuConfig) {
  const freeRadius = Number(menuConfig?.freeDeliveryRadiusKm ?? 3)
  const baseFee = Number(menuConfig?.deliveryFee ?? 8000)
  const maxKm = Number(menuConfig?.maxDeliveryKm ?? 10)

  if (distanceKm == null) {
    return {
      fee: 0,
      isFree: false,
      needsGps: true,
      outOfRange: false,
      label: `Wajib ambil lokasi GPS (Gratis ongkir < ${freeRadius} km)`,
    }
  }
  if (maxKm > 0 && distanceKm > maxKm) {
    return {
      fee: baseFee,
      isFree: false,
      outOfRange: true,
      label: `Di luar jangkauan (maks. ${maxKm} km)`,
    }
  }
  if (distanceKm < freeRadius) {
    return {
      fee: 0,
      isFree: true,
      outOfRange: false,
      label: `Gratis Ongkir (< ${freeRadius} km) 🎉`,
    }
  }
  return {
    fee: baseFee,
    isFree: false,
    outOfRange: false,
    label: `Ongkir Flat (${distanceKm} km)`,
  }
}

export const DEFAULT_GAME_VOUCHER_TIERS = [
  { code: 'BARISTA1', minPoints: 500, discount: 1000 },
  { code: 'BARISTA2', minPoints: 1000, discount: 2000 },
  { code: 'BARISTA3', minPoints: 2000, discount: 5000 },
]

export const DEFAULT_GAME_VOUCHER_MIN_SPEND = 15000

export function parseGameVoucherTiers(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (Array.isArray(arr) && arr.length > 0) {
      return arr
        .map((t, idx) => ({
          code: String(t.code || `BARISTA${idx + 1}`).trim().toUpperCase(),
          minPoints: Math.max(0, Number(t.minPoints || 0)),
          discount: Math.max(0, Number(t.discount || 0)),
          discountType: t.discountType === 'percent' ? 'percent' : 'fixed',
        }))
        .sort((a, b) => a.minPoints - b.minPoints)
    }
  } catch {
    // ignore
  }
  return DEFAULT_GAME_VOUCHER_TIERS.map((t) => ({ ...t, discountType: 'fixed' }))
}

export function buildGameIframeSrc(menu, storeCode) {
  const activeGameTiers = (menu?.gameVoucherTiers || []).filter((t) => t.code && t.discount > 0)
  const tiersParam = activeGameTiers
    .map((t) => `${t.code}:${t.minPoints}:${t.discount}:${t.discountType === 'percent' ? 'percent' : 'fixed'}`)
    .join(',')
  return `/game/index.html?shop=${encodeURIComponent(
    menu?.shopName || 'NAQANO'
  )}&store=${encodeURIComponent(storeCode || '')}${
    tiersParam ? `&tiers=${encodeURIComponent(tiersParam)}` : ''
  }`
}

export function parseFlashSaleItems(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (Array.isArray(arr)) {
      return arr
        .filter((it) => it && it.productId != null && Number(it.promoPrice) >= 0)
        .map((it) => ({
          productId: Number(it.productId),
          promoPrice: Math.max(0, Number(it.promoPrice || 0)),
        }))
    }
  } catch {
    // ignore
  }
  return []
}

function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 23 || min < 0 || min > 59) return null
  return h * 60 + min
}

export function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds || 0)))
  const hh = String(Math.floor(s / 3600)).padStart(2, '0')
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

/**
 * Evaluate whether store is currently open based on manual toggle + optional operating hours.
 */
export function getStoreOpenStatus(menu, now = new Date()) {
  if (!menu) return { isOpen: true, reason: 'open', hoursLabel: '', message: '' }
  const openTime = menu.storeOpenTime || '08:00'
  const closeTime = menu.storeCloseTime || '22:00'
  const hoursLabel = menu.storeHoursEnabled ? `${openTime} – ${closeTime}` : ''
  const closedMsg =
    (menu.storeClosedMessage || '').trim() ||
    'Maaf, toko sedang tutup saat ini. Silakan kembali lagi saat jam buka ya! ☕'

  if (menu.storeIsOpen === false) {
    return { isOpen: false, reason: 'manual', hoursLabel, message: closedMsg }
  }

  if (menu.storeHoursEnabled) {
    const startMin = parseTimeToMinutes(openTime)
    const endMin = parseTimeToMinutes(closeTime)
    if (startMin != null && endMin != null && startMin !== endMin) {
      const nowMin = now.getHours() * 60 + now.getMinutes()
      const inRange =
        startMin < endMin
          ? nowMin >= startMin && nowMin < endMin
          : nowMin >= startMin || nowMin < endMin
      if (!inRange) {
        return {
          isOpen: false,
          reason: 'hours',
          hoursLabel,
          message: `Toko buka pukul ${openTime} – ${closeTime}. ${closedMsg}`,
        }
      }
    }
  }

  return { isOpen: true, reason: 'open', hoursLabel, message: '' }
}

/**
 * Evaluate active Flash Sale schedule, countdown, and product promo map.
 */
export function getFlashSaleState(menu, now = new Date()) {
  const empty = {
    enabled: false,
    isActive: false,
    isUpcomingToday: false,
    title: 'Flash Sale',
    start: '13:30',
    end: '16:00',
    remainingSeconds: 0,
    countdownText: '',
    itemMap: new Map(),
  }
  if (!menu || !menu.flashSaleEnabled) return empty

  const items = parseFlashSaleItems(menu.flashSaleItems)
  if (items.length === 0) return empty

  const start = menu.flashSaleStart || '13:30'
  const end = menu.flashSaleEnd || '16:00'
  const days = menu.flashSaleDays || 'all'
  const title = (menu.flashSaleTitle || '').trim() || 'Flash Sale Hari Ini'

  const dow = now.getDay() // 0 Sun .. 6 Sat
  const dayMatches =
    days === 'all' ||
    (days === 'weekday' && dow >= 1 && dow <= 5) ||
    (days === 'weekend' && (dow === 0 || dow === 6))

  const startMin = parseTimeToMinutes(start)
  const endMin = parseTimeToMinutes(end)
  if (!dayMatches || startMin == null || endMin == null) {
    return { ...empty, enabled: true, title, start, end }
  }

  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()
  const startSec = startMin * 60
  const endSec = endMin * 60

  let isActive = false
  let remainingSeconds = 0
  let isUpcomingToday = false

  if (startSec < endSec) {
    if (nowSec >= startSec && nowSec < endSec) {
      isActive = true
      remainingSeconds = endSec - nowSec
    } else if (nowSec < startSec) {
      isUpcomingToday = true
    }
  } else if (startSec > endSec) {
    // Overnight schedule
    if (nowSec >= startSec) {
      isActive = true
      remainingSeconds = 24 * 3600 - nowSec + endSec
    } else if (nowSec < endSec) {
      isActive = true
      remainingSeconds = endSec - nowSec
    } else {
      isUpcomingToday = true
    }
  }

  const itemMap = new Map()
  if (isActive) {
    items.forEach((it) => {
      itemMap.set(Number(it.productId), it.promoPrice)
    })
  }

  return {
    enabled: true,
    isActive,
    isUpcomingToday,
    title,
    start,
    end,
    remainingSeconds,
    countdownText: isActive ? formatCountdown(remainingSeconds) : '',
    itemMap,
  }
}

export function getProductPricing(prod, flashSaleState) {
  const basePrice = Number(prod?.priceDirect || 0)
  if (!flashSaleState?.isActive || !flashSaleState.itemMap?.has(Number(prod?.id))) {
    return {
      basePrice,
      finalPrice: basePrice,
      isDiscounted: false,
      discountPercent: 0,
    }
  }
  const promoPrice = Number(flashSaleState.itemMap.get(Number(prod.id)))
  if (promoPrice >= basePrice || promoPrice < 0) {
    return {
      basePrice,
      finalPrice: basePrice,
      isDiscounted: false,
      discountPercent: 0,
    }
  }
  const discountPercent = basePrice > 0 ? Math.round(((basePrice - promoPrice) / basePrice) * 100) : 0
  return {
    basePrice,
    finalPrice: promoPrice,
    isDiscounted: true,
    discountPercent,
  }
}

export async function fetchStoreVouchers(storeCode = getStoreCode()) {
  try {
    const { data, error } = await supabase
      .from('vouchers')
      .select('*')
      .eq('store_code', storeCode)
      .order('created_at', { ascending: false })
    if (error) return []
    return data || []
  } catch {
    return []
  }
}

export async function upsertStoreVoucher({
  storeCode = getStoreCode(),
  code,
  discountType = 'fixed',
  discountValue = 0,
  minSpend = 0,
  isActive = true,
}) {
  const cleanCode = String(code || '').trim().toUpperCase().replace(/\s+/g, '')
  if (!cleanCode) throw new Error('Kode voucher wajib diisi')
  const val = Math.max(0, Number(discountValue || 0))
  if (val <= 0) throw new Error('Nominal / persen diskon harus lebih dari 0')
  if (discountType === 'percent' && val > 100) {
    throw new Error('Diskon persen maksimal 100%')
  }

  const row = {
    store_code: storeCode,
    code: cleanCode,
    discount_type: discountType === 'percent' ? 'percent' : 'fixed',
    discount_value: val,
    min_spend: Math.max(0, Number(minSpend || 0)),
    is_active: Boolean(isActive),
  }

  const { data, error } = await supabase
    .from('vouchers')
    .upsert(row, { onConflict: 'store_code,code' })
    .select()
    .single()

  if (error) throw new Error(error.message)
  return data
}

export async function deleteStoreVoucher(voucherId) {
  if (!voucherId) return
  const { error } = await supabase
    .from('vouchers')
    .delete()
    .eq('id', voucherId)
  if (error) throw new Error(error.message)
}

/**
 * Built-in + Store Game Tier + Cloud voucher validation
 */
export async function validateVoucherCode(
  storeCode,
  rawCode,
  subtotal,
  gameTiers = DEFAULT_GAME_VOUCHER_TIERS,
  gameMinSpend = DEFAULT_GAME_VOUCHER_MIN_SPEND
) {
  const code = (rawCode || '').trim().toUpperCase()
  if (!code) return { valid: false, message: 'Masukkan kode voucher' }

  // 1. Check Cloud `vouchers` table FIRST so Voucher Management is always the single source of truth
  try {
    const { data, error } = await supabase
      .from('vouchers')
      .select('*')
      .eq('store_code', storeCode)
      .eq('code', code)
      .eq('is_active', true)
      .maybeSingle()

    if (!error && data) {
      if (subtotal < Number(data.min_spend || 0)) {
        return {
          valid: false,
          message: `Minimal belanja Rp ${Number(data.min_spend).toLocaleString('id-ID')} untuk voucher ${code}`,
        }
      }
      const discount =
        data.discount_type === 'percent'
          ? Math.round((subtotal * Number(data.discount_value || 0)) / 100)
          : Number(data.discount_value || 0)

      const labelText =
        data.discount_type === 'percent'
          ? `Voucher ${code} (-${data.discount_value}%)`
          : `Voucher ${code} (-Rp ${Number(data.discount_value).toLocaleString('id-ID')})`

      return {
        valid: true,
        code,
        discount: Math.min(discount, subtotal),
        label: labelText,
      }
    }
  } catch {
    // fall through to built-in game tiers if offline/unmigrated
  }

  // 2. Fallback to configured Game Voucher Tiers
  const tiers = parseGameVoucherTiers(gameTiers)
  const minSpend = Math.max(0, Number(gameMinSpend ?? DEFAULT_GAME_VOUCHER_MIN_SPEND))
  const matchedTier = tiers.find((t) => t.code === code && t.discount > 0)

  if (matchedTier) {
    if (subtotal < minSpend) {
      return {
        valid: false,
        message: `Minimal belanja Rp ${minSpend.toLocaleString('id-ID')} untuk voucher ${code}`,
      }
    }
    return {
      valid: true,
      code,
      discount: Math.min(matchedTier.discount, subtotal),
      label: `Reward Game ${code} (-Rp ${matchedTier.discount.toLocaleString('id-ID')})`,
    }
  }

  // 3. Backward-compatible legacy BARISTA5K code
  if (code === 'BARISTA5K') {
    if (subtotal < minSpend) {
      return {
        valid: false,
        message: `Minimal belanja Rp ${minSpend.toLocaleString('id-ID')} untuk voucher BARISTA5K`,
      }
    }
    const highest = tiers.filter((t) => t.discount > 0).slice(-1)[0]
    const legacyDiscount = highest ? highest.discount : 5000
    return {
      valid: true,
      code,
      discount: Math.min(legacyDiscount, subtotal),
      label: `Reward Barista Rush (-Rp ${legacyDiscount.toLocaleString('id-ID')})`,
    }
  }

  return { valid: false, message: 'Kode voucher tidak ditemukan atau sudah tidak aktif' }
}

export function getLicenseFeatureFlags() {
  try {
    const lic = JSON.parse(localStorage.getItem('bestari_license') || '{}')
    const isTrial = (lic.type || 'TRIAL').toUpperCase() === 'TRIAL'
    return {
      tier: (lic.type || 'TRIAL').toUpperCase(),
      enableSelfService: lic.enableSelfService ?? !isTrial,
      enableDelivery: lic.enableDelivery ?? !isTrial,
      enableGame: lic.enableGame ?? true,
    }
  } catch {
    return { tier: 'TRIAL', enableSelfService: false, enableDelivery: false, enableGame: true }
  }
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

  const gameTiers = parseGameVoucherTiers(settings.gameVoucherTiers)
  const gameMinSpend = Math.max(0, Number(settings.gameVoucherMinSpend ?? DEFAULT_GAME_VOUCHER_MIN_SPEND))
  const flashSaleItems = parseFlashSaleItems(settings.flashSaleItems)
  const storeConfigEntry = {
    id: '__store_config__',
    isConfig: true,
    bankName: (settings.bankName || '').trim(),
    bankAccount: (settings.bankAccount || '').trim(),
    bankHolder: (settings.bankHolder || '').trim(),
    gameVoucherTiers: gameTiers,
    gameVoucherMinSpend: gameMinSpend,
    // Store Open/Close & Operating Hours
    storeIsOpen: settings.storeIsOpen !== 'false',
    storeHoursEnabled: settings.storeHoursEnabled === 'true',
    storeOpenTime: settings.storeOpenTime || '08:00',
    storeCloseTime: settings.storeCloseTime || '22:00',
    storeClosedMessage: (settings.storeClosedMessage || '').trim(),
    // Promo Banner
    promoBannerEnabled: settings.promoBannerEnabled === 'true',
    promoBannerTitle: (settings.promoBannerTitle || '').trim(),
    promoBannerSubtitle: (settings.promoBannerSubtitle || '').trim(),
    promoBannerVoucherCode: (settings.promoBannerVoucherCode || '').trim().toUpperCase(),
    // Scheduled Flash Sale
    flashSaleEnabled: settings.flashSaleEnabled === 'true',
    flashSaleTitle: (settings.flashSaleTitle || '').trim() || 'Flash Sale Ngopi Siang',
    flashSaleStart: settings.flashSaleStart || '13:30',
    flashSaleEnd: settings.flashSaleEnd || '16:00',
    flashSaleDays: settings.flashSaleDays || 'all',
    flashSaleItems,
  }
  const addonsWithConfig = [
    ...activeAddons.filter((a) => !a?.isConfig),
    storeConfigEntry,
  ]

  const payload = {
    store_code: storeCode,
    shop_name: settings.shopName || 'NAQANO Coffee',
    shop_address: settings.shopAddress || '',
    shop_logo: settings.shopLogo || '',
    qris_number: settings.qrisNumber || '',
    delivery_enabled: settings.deliveryEnabled !== 'false',
    game_enabled: settings.gameEnabled !== 'false',
    shop_lat: settings.shopLat ? Number(settings.shopLat) : null,
    shop_lng: settings.shopLng ? Number(settings.shopLng) : null,
    free_delivery_radius_km: Number(settings.freeDeliveryRadiusKm ?? 3),
    delivery_fee: Number(settings.deliveryFee ?? 8000),
    max_delivery_km: Number(settings.maxDeliveryKm ?? 10),
    categories,
    products: activeProducts,
    addons: addonsWithConfig,
    updated_at: new Date().toISOString(),
  }

  // Seed missing game tier vouchers without overwriting Voucher Management entries
  try {
    const voucherRows = gameTiers
      .filter((t) => t.code && t.discount > 0)
      .map((t) => ({
        store_code: storeCode,
        code: t.code,
        discount_type: 'fixed',
        discount_value: t.discount,
        min_spend: gameMinSpend,
        is_active: true,
      }))
    if (voucherRows.length > 0) {
      await supabase
        .from('vouchers')
        .upsert(voucherRows, { onConflict: 'store_code,code', ignoreDuplicates: true })
    }
  } catch {
    // ignore if vouchers table not yet migrated
  }

  let { error } = await supabase
    .from('public_menus')
    .upsert(payload, { onConflict: 'store_code' })

  // Graceful fallback if new delivery columns haven't been migrated in Supabase yet
  if (error && error.message?.includes('column')) {
    const basicPayload = {
      store_code: storeCode,
      shop_name: payload.shop_name,
      shop_address: payload.shop_address,
      shop_logo: payload.shop_logo,
      qris_number: payload.qris_number,
      categories,
      products: activeProducts,
      addons: addonsWithConfig,
      updated_at: payload.updated_at,
    }
    const retry = await supabase
      .from('public_menus')
      .upsert(basicPayload, { onConflict: 'store_code' })
    error = retry.error
  }

  if (error) {
    throw new Error(error.message)
  }

  return { storeCode, count: activeProducts.length }
}

/**
 * Fetch menu for Customer Self-Service page (/order).
 * Strictly validates that `storeCode` is registered in Supabase `public_menus`.
 */
export async function fetchPublicMenu(storeCode) {
  const cleanCode = (storeCode || '').trim().toLowerCase()
  if (!cleanCode) {
    return { notFound: true, storeCode: '' }
  }

  try {
    const [menuRes, voucherRes] = await Promise.all([
      supabase
        .from('public_menus')
        .select('*')
        .eq('store_code', cleanCode)
        .maybeSingle(),
      supabase
        .from('vouchers')
        .select('code, discount_type, discount_value, min_spend, is_active')
        .eq('store_code', cleanCode),
    ])

    const { data, error } = menuRes
    if (error || !data || !Array.isArray(data.products) || data.products.length === 0) {
      return { notFound: true, storeCode: cleanCode }
    }

    const rawAddons = Array.isArray(data.addons) ? data.addons : []
    const storeConfig = rawAddons.find((a) => a?.isConfig) || {}
    const cleanAddons = rawAddons.filter((a) => !a?.isConfig)

    const liveVoucherMap = new Map(
      (voucherRes?.data || []).map((v) => [String(v.code || '').trim().toUpperCase(), v])
    )

    const rawGameTiers = storeConfig.gameVoucherTiers
      ? parseGameVoucherTiers(storeConfig.gameVoucherTiers)
      : DEFAULT_GAME_VOUCHER_TIERS.map((t) => ({ ...t, discountType: 'fixed' }))

    // Sync live discount value & type from Voucher Management table automatically
    const gameVoucherTiers = rawGameTiers
      .map((t) => {
        const live = liveVoucherMap.get(t.code)
        if (!live) return t
        if (live.is_active === false) {
          return { ...t, discount: 0 }
        }
        return {
          ...t,
          discount: Number(live.discount_value || 0),
          discountType: live.discount_type === 'percent' ? 'percent' : 'fixed',
        }
      })
      .sort((a, b) => a.minPoints - b.minPoints)
    const gameVoucherMinSpend = Number(
      storeConfig.gameVoucherMinSpend ?? DEFAULT_GAME_VOUCHER_MIN_SPEND
    )
    const bankName = storeConfig.bankName || ''
    const bankAccount = storeConfig.bankAccount || ''
    const bankHolder = storeConfig.bankHolder || ''

    return {
      notFound: false,
      source: 'cloud',
      storeCode: data.store_code,
      shopName: data.shop_name || 'NAQANO Coffee',
      shopAddress: data.shop_address || '',
      shopLogo: data.shop_logo || '',
      qrisNumber: data.qris_number || '',
      bankName,
      bankAccount,
      bankHolder,
      deliveryEnabled: data.delivery_enabled !== false,
      gameEnabled: data.game_enabled !== false,
      shopLat: data.shop_lat ?? null,
      shopLng: data.shop_lng ?? null,
      freeDeliveryRadiusKm: Number(data.free_delivery_radius_km ?? 3),
      deliveryFee: Number(data.delivery_fee ?? 8000),
      maxDeliveryKm: Number(data.max_delivery_km ?? 10),
      gameVoucherTiers,
      gameVoucherMinSpend,
      // Store Open/Close & Operating Hours
      storeIsOpen: storeConfig.storeIsOpen !== false,
      storeHoursEnabled: Boolean(storeConfig.storeHoursEnabled),
      storeOpenTime: storeConfig.storeOpenTime || '08:00',
      storeCloseTime: storeConfig.storeCloseTime || '22:00',
      storeClosedMessage: storeConfig.storeClosedMessage || '',
      // Promo Banner
      promoBannerEnabled: Boolean(storeConfig.promoBannerEnabled),
      promoBannerTitle: storeConfig.promoBannerTitle || '',
      promoBannerSubtitle: storeConfig.promoBannerSubtitle || '',
      promoBannerVoucherCode: storeConfig.promoBannerVoucherCode || '',
      // Flash Sale
      flashSaleEnabled: Boolean(storeConfig.flashSaleEnabled),
      flashSaleTitle: storeConfig.flashSaleTitle || 'Flash Sale Ngopi Siang',
      flashSaleStart: storeConfig.flashSaleStart || '13:30',
      flashSaleEnd: storeConfig.flashSaleEnd || '16:00',
      flashSaleDays: storeConfig.flashSaleDays || 'all',
      flashSaleItems: parseFlashSaleItems(storeConfig.flashSaleItems),
      categories: data.categories || [],
      products: data.products || [],
      addons: cleanAddons,
    }
  } catch {
    return { notFound: true, storeCode: cleanCode }
  }
}

/**
 * Submit customer self-service order to Supabase (Dine-In, Takeaway, or Delivery)
 */
export async function createSelfServiceOrder({
  storeCode,
  orderMode = 'dine_in',
  tableNo,
  customerName,
  customerPhone = '',
  deliveryAddress = '',
  mapsUrl = '',
  distanceKm = null,
  deliveryFee = 0,
  voucherCode = '',
  discountAmount = 0,
  notes,
  paymentMethod,
  items,
  total,
}) {
  const orderCode = generateOrderCode()
  const modeLabel =
    orderMode === 'delivery'
      ? 'Delivery'
      : orderMode === 'takeaway'
      ? 'Takeaway'
      : tableNo || 'Meja'

  const payload = {
    store_code: storeCode || getStoreCode(),
    order_code: orderCode,
    order_mode: orderMode,
    table_no: modeLabel,
    customer_name: customerName?.trim() || 'Tamu',
    customer_phone: customerPhone?.trim() || '',
    delivery_address: deliveryAddress?.trim() || '',
    maps_url: mapsUrl || '',
    distance_km: distanceKm,
    delivery_fee: Number(deliveryFee || 0),
    voucher_code: voucherCode || '',
    discount_amount: Number(discountAmount || 0),
    notes: notes?.trim() || '',
    payment_method: paymentMethod || 'cash',
    items,
    total,
    status: 'pending',
  }

  let { data, error } = await supabase
    .from('self_service_orders')
    .insert(payload)
    .select()
    .single()

  // Graceful fallback if new delivery columns haven't been migrated yet
  if (error && error.message?.includes('column')) {
    const packedNotes = [
      orderMode === 'delivery' ? `[DELIVERY]` : orderMode === 'takeaway' ? `[TAKEAWAY]` : '',
      customerPhone ? `WA:${customerPhone}` : '',
      deliveryAddress ? `Alamat:${deliveryAddress}` : '',
      mapsUrl ? `Maps:${mapsUrl}` : '',
      voucherCode ? `Voucher:${voucherCode} (-${discountAmount})` : '',
      notes?.trim() || '',
    ]
      .filter(Boolean)
      .join(' | ')

    const fallbackPayload = {
      store_code: payload.store_code,
      order_code: payload.order_code,
      table_no: payload.table_no,
      customer_name: payload.customer_name,
      notes: packedNotes,
      payment_method: payload.payment_method,
      items: payload.items,
      total: payload.total,
      status: 'pending',
    }
    const retry = await supabase
      .from('self_service_orders')
      .insert(fallbackPayload)
      .select()
      .single()
    data = retry.data
    error = retry.error
  }

  if (error || !data) {
    throw new Error(error?.message || 'Gagal mengirim pesanan')
  }

  triggerOrderPush(payload.store_code, data)
  return { source: 'cloud', order: data }
}

export function isOrderReceivedByCustomer(order) {
  return Boolean((order?.notes || '').includes('[CUSTOMER_RECEIVED]'))
}

export function stripInternalOrderTags(notes) {
  return String(notes || '')
    .replace(/\[QRIS_PAID_CLAIMED\]/g, '')
    .replace(/\[CUSTOMER_RECEIVED\]/g, '')
    .trim()
}

export async function confirmOrderReceivedByCustomer(order) {
  if (!order?.id) return null
  const currentNotes = String(order.notes || '')
  const nextNotes = currentNotes.includes('[CUSTOMER_RECEIVED]')
    ? currentNotes
    : [currentNotes.trim(), '[CUSTOMER_RECEIVED]'].filter(Boolean).join(' ')

  const { data, error } = await supabase
    .from('self_service_orders')
    .update({
      status: 'completed',
      notes: nextNotes,
    })
    .eq('id', order.id)
    .select()
    .single()

  if (error) throw new Error(error.message)

  if (data) {
    triggerOrderPush(data.store_code, {
      ...data,
      customer_name: `${data.customer_name} (✅ Pesanan Diterima Customer)`,
    })
  }
  return data
}

export async function fetchActiveSelfServiceOrders(storeCode = getStoreCode()) {
  try {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
    const [activeRes, receivedRes] = await Promise.all([
      supabase
        .from('self_service_orders')
        .select('*')
        .eq('store_code', storeCode)
        .in('status', ['pending', 'preparing', 'ready', 'delivering'])
        .order('created_at', { ascending: false }),
      supabase
        .from('self_service_orders')
        .select('*')
        .eq('store_code', storeCode)
        .eq('status', 'completed')
        .ilike('notes', '%[CUSTOMER_RECEIVED]%')
        .gte('created_at', twoHoursAgo)
        .order('created_at', { ascending: false })
        .limit(10),
    ])

    const activeList = activeRes.error ? [] : activeRes.data || []
    const receivedList = receivedRes.error ? [] : receivedRes.data || []
    const seen = new Set(activeList.map((o) => o.id))
    return [...activeList, ...receivedList.filter((o) => !seen.has(o.id))]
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
  claimed_paid: { label: 'Bukti Bayar Terkirim (Cek Kasir)', bg: '#dbeafe', color: '#1d4ed8' },
  paid: { label: 'LUNAS ✓', bg: '#d1fae5', color: '#047857' },
}

export function getOrderPaymentStatus(order) {
  if (!order) return 'unpaid'
  if (order.payment_status === 'paid') return 'paid'
  if (order.payment_status === 'claimed_paid') return 'claimed_paid'
  if ((order.notes || '').includes('[QRIS_PAID_CLAIMED]')) return 'claimed_paid'
  return 'unpaid'
}

export function getOrderPaymentProof(order) {
  return order?.payment_proof || ''
}

/**
 * Compress an uploaded image File into a lightweight JPEG data URL (~50-120 KB)
 * so customers can upload payment screenshots/photos quickly on mobile.
 */
export function compressPaymentProofImage(file, maxWidth = 960, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('File gambar tidak ditemukan'))
      return
    }
    if (!file.type || !file.type.startsWith('image/')) {
      reject(new Error('File harus berupa gambar (JPG/PNG/WEBP)'))
      return
    }
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Gagal membaca file gambar'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Format gambar tidak valid'))
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        resolve(dataUrl)
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}

export async function claimQrisPaid(order, paymentProof = '') {
  const methodLabel =
    order?.payment_method === 'transfer' ? 'Transfer' : 'QRIS'

  // Try updating payment_status + payment_proof first
  const fullPatch = { payment_status: 'claimed_paid' }
  if (paymentProof) fullPatch.payment_proof = paymentProof

  let { data, error } = await supabase
    .from('self_service_orders')
    .update(fullPatch)
    .eq('id', order.id)
    .select()
    .single()

  // Graceful fallback if payment_proof column hasn't been migrated in Supabase yet
  if (error && paymentProof && error.message?.includes('column')) {
    const retry = await supabase
      .from('self_service_orders')
      .update({ payment_status: 'claimed_paid' })
      .eq('id', order.id)
      .select()
      .single()
    data = retry.data
    error = retry.error
  }

  if (!error && data) {
    triggerOrderPush(data.store_code, {
      ...data,
      customer_name: `${data.customer_name} (✅ Bukti Bayar ${methodLabel})`,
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
      customer_name: `${fallbackData.customer_name} (✅ Bukti Bayar ${methodLabel})`,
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
 * Find an existing local Dexie transaction linked to a Self-Service order
 * (matches by selfServiceOrderId or receiptNo prefix `${order_code}-`).
 */
async function findLocalTransactionForSelfService(ssOrder) {
  if (!ssOrder) return null
  const all = await db.transactions
    .where('status')
    .anyOf(['waiting_payment', 'on_process'])
    .toArray()
  return (
    all.find(
      (t) =>
        (t.selfServiceOrderId && t.selfServiceOrderId === ssOrder.id) ||
        (ssOrder.order_code && (t.receiptNo || '').startsWith(`${ssOrder.order_code}-`))
    ) || null
  )
}

/**
 * Mark a Self-Service order as verified PAID (QRIS / Transfer) and move any
 * hanging local `waiting_payment` transaction straight to `on_process` (Barista).
 */
export async function verifySelfServiceOrderPaid(ssOrder) {
  if (!ssOrder) return null
  const totalAmount = Number(ssOrder.total || 0)
  const existing = await findLocalTransactionForSelfService(ssOrder)

  if (existing) {
    await db.transactions.update(existing.id, {
      status: existing.status === 'waiting_payment' ? 'on_process' : existing.status,
      paidAmount: totalAmount || Number(existing.total || 0),
      paymentMethod: ssOrder.payment_method || existing.paymentMethod,
      paymentProof: ssOrder.payment_proof || existing.paymentProof || '',
      selfServiceOrderId: ssOrder.id,
    })
    const nextStatus = ssOrder.status === 'pending' ? 'preparing' : ssOrder.status
    await updateSelfServiceOrderStatus(ssOrder.id, nextStatus, 'paid')
    return existing.id
  }

  return importSelfServiceOrderToPos(ssOrder, true)
}

/**
 * Import a cloud Self-Service order into local Dexie POS queue/transactions
 * so Kasir can process payment (or jump straight to Barista if QRIS/Transfer is verified paid).
 */
export async function importSelfServiceOrderToPos(ssOrder, isVerifiedPaid = false) {
  const alreadyPaid = isVerifiedPaid || getOrderPaymentStatus(ssOrder) === 'paid'
  const totalAmount = Number(ssOrder.total || 0)

  // Avoid duplicate local transaction if already imported
  const existing = await findLocalTransactionForSelfService(ssOrder)
  if (existing) {
    if (alreadyPaid) {
      await db.transactions.update(existing.id, {
        status: existing.status === 'waiting_payment' ? 'on_process' : existing.status,
        paidAmount: totalAmount || Number(existing.total || 0),
        paymentProof: ssOrder.payment_proof || existing.paymentProof || '',
        selfServiceOrderId: ssOrder.id,
      })
    }
    await updateSelfServiceOrderStatus(
      ssOrder.id,
      ssOrder.status === 'pending' ? 'preparing' : ssOrder.status,
      alreadyPaid ? 'paid' : null
    )
    return existing.id
  }

  const isDeliveryMode = ssOrder.order_mode === 'delivery' || ssOrder.table_no === 'Delivery'
  const isTakeawayMode = ssOrder.order_mode === 'takeaway' || ssOrder.table_no === 'Takeaway'
  const locationLabel = isDeliveryMode
    ? 'Delivery'
    : isTakeawayMode
    ? 'Takeaway'
    : `Meja ${ssOrder.table_no}`

  const receiptNo = `${ssOrder.order_code}-${Date.now().toString().slice(-4)}`
  const txId = await db.transactions.add({
    receiptNo,
    createdAt: ssOrder.created_at || new Date().toISOString(),
    orderType: isDeliveryMode ? 'delivery' : isTakeawayMode ? 'takeaway' : 'dine_in',
    platform: 'direct',
    paymentMethod: ssOrder.payment_method || 'cash',
    status: alreadyPaid ? 'on_process' : 'waiting_payment',
    customerName: `${ssOrder.customer_name} • ${locationLabel}`,
    notes: stripInternalOrderTags(ssOrder.notes),
    subtotal: totalAmount,
    tax: 0,
    discount: 0,
    total: totalAmount,
    paidAmount: alreadyPaid ? totalAmount : 0,
    changeAmount: 0,
    paymentProof: ssOrder.payment_proof || '',
    selfServiceOrderId: ssOrder.id,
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
    alreadyPaid ? 'paid' : null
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
