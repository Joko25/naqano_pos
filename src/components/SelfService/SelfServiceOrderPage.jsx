import { useEffect, useMemo, useState } from 'react'
import QRCode from 'qrcode'
import {
  Search,
  ShoppingBag,
  Gamepad2,
  X,
  Plus,
  Minus,
  CheckCircle2,
  Coffee,
  Sparkles,
  Download,
  MapPin,
  Tag,
  Utensils,
  Bike,
  QrCode,
  Banknote,
  ClipboardList,
  Clock,
  RotateCcw,
  Copy,
  Building2,
  Upload,
  Image as ImageIcon,
  Zap,
  Megaphone,
  Store,
} from 'lucide-react'
import { formatRp } from '../../utils/format'
import { generateDynamicQRIS } from '../../utils/qris'
import { getProductImage } from '../../utils/menuImages'
import {
  ORDER_MODE_LABELS,
  PAYMENT_STATUS_META,
  SELF_SERVICE_STATUS,
  appendItemsToSelfServiceOrder,
  calculateDistanceKm,
  claimQrisPaid,
  compressPaymentProofImage,
  computeDeliveryFee,
  confirmOrderReceivedByCustomer,
  createSelfServiceOrder,
  fetchPublicMenu,
  fetchSelfServiceOrderById,
  getFlashSaleState,
  getOrderPaymentProof,
  getOrderPaymentStatus,
  getProductPricing,
  getStoreOpenStatus,
  isOrderReceivedByCustomer,
  playOrderChime,
  subscribeSelfServiceOrders,
  validateVoucherCode,
} from '../../utils/selfService'
import './SelfService.css'

export default function SelfServiceOrderPage() {
  const params = new URLSearchParams(window.location.search)
  const mejaParam = params.get('meja') || params.get('table') || ''
  const modeParam = (params.get('mode') || '').trim().toLowerCase()
  const initialTable = mejaParam || 'Takeaway'
  const storeCode = (params.get('store') || '').trim().toLowerCase()

  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState('Semua')

  // Order Mode: dine_in | takeaway | delivery
  const hasTableParam = Boolean(mejaParam)
  const [orderMode, setOrderMode] = useState(
    hasTableParam
      ? modeParam === 'delivery' || modeParam === 'takeaway' || modeParam === 'dine_in'
        ? modeParam
        : 'dine_in'
      : 'delivery'
  )

  const [cart, setCart] = useState([])
  const [selectedProd, setSelectedProd] = useState(null)
  const [chosenTemp, setChosenTemp] = useState('Ice')
  const [chosenAddons, setChosenAddons] = useState([])

  const profileStorageKey = 'naqano_ss_customer_profile_v1'
  const savedProfile = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(profileStorageKey) || '{}')
    } catch {
      return {}
    }
  }, [])

  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [customerName, setCustomerName] = useState(savedProfile.customerName || '')
  const [customerPhone, setCustomerPhone] = useState(savedProfile.customerPhone || '')
  const [tableNo, setTableNo] = useState(initialTable)
  const [deliveryAddress, setDeliveryAddress] = useState(savedProfile.deliveryAddress || '')
  const [mapsUrl, setMapsUrl] = useState(savedProfile.mapsUrl || '')
  const [distanceKm, setDistanceKm] = useState(savedProfile.distanceKm ?? null)
  const [gpsLoading, setGpsLoading] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [gpsFallbackOpen, setGpsFallbackOpen] = useState(false)
  const [skipGpsConfirmed, setSkipGpsConfirmed] = useState(false)
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('qris')
  const [submitting, setSubmitting] = useState(false)

  // Voucher state
  const [voucherInput, setVoucherInput] = useState('')
  const [appliedVoucher, setAppliedVoucher] = useState(null)
  const [voucherMsg, setVoucherMsg] = useState('')

  const orderStorageKey = `naqano_ss_active_order_${storeCode}`
  const historyStorageKey = `naqano_ss_order_history_${storeCode}`

  const [orderHistory, setOrderHistory] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(historyStorageKey) || '[]')
      return Array.isArray(saved) ? saved : []
    } catch {
      return []
    }
  })
  const [historyOpen, setHistoryOpen] = useState(false)
  const [refreshingHistory, setRefreshingHistory] = useState(false)

  function upsertOrderHistory(order) {
    if (!order?.id) return
    setOrderHistory((prev) => {
      const filtered = prev.filter((o) => o.id !== order.id)
      const next = [order, ...filtered].slice(0, 15)
      try {
        localStorage.setItem(historyStorageKey, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  async function refreshHistoryStatuses(list = orderHistory) {
    const ongoing = list.filter(
      (o) => o?.id && o.status !== 'completed' && o.status !== 'canceled'
    )
    if (ongoing.length === 0) return
    setRefreshingHistory(true)
    try {
      const updates = await Promise.all(
        ongoing.map((o) => fetchSelfServiceOrderById(o.id))
      )
      setOrderHistory((prev) => {
        const map = new Map(
          updates.filter(Boolean).map((u) => [u.id, u])
        )
        const next = prev.map((o) => map.get(o.id) || o)
        try {
          localStorage.setItem(historyStorageKey, JSON.stringify(next))
        } catch {
          // ignore
        }
        return next
      })
    } finally {
      setRefreshingHistory(false)
    }
  }

  function handleReorder(order) {
    if (!Array.isArray(order?.items) || order.items.length === 0) return
    const restoredCart = order.items.map((it, idx) => ({
      key: it.key || `${it.productId || idx}-${it.temp || 'None'}-${idx}`,
      productId: it.productId || idx,
      name: it.name,
      emoji: it.emoji || '☕',
      temp: it.temp || 'None',
      qty: Number(it.qty || 1),
      unitPrice: Number(it.unitPrice || it.price || 0),
      costPrice: Number(it.costPrice || 0),
      selectedAddons: Array.isArray(it.selectedAddons) ? it.selectedAddons : [],
    }))
    setCart(restoredCart)
    setActiveOrder(null)
    setAddingMore(false)
    setHistoryOpen(false)
    setCheckoutOpen(true)
  }

  const [activeOrder, setActiveOrder] = useState(() => {
    try {
      const saved = localStorage.getItem(orderStorageKey)
      if (!saved) return null
      const parsed = JSON.parse(saved)
      const createdMs = parsed?.created_at ? new Date(parsed.created_at).getTime() : 0
      if (createdMs && Date.now() - createdMs > 12 * 60 * 60 * 1000) {
        localStorage.removeItem(orderStorageKey)
        return null
      }
      return parsed
    } catch {
      return null
    }
  })

  const [addingMore, setAddingMore] = useState(false)
  const [gameOpen, setGameOpen] = useState(false)
  const [qrisImgUrl, setQrisImgUrl] = useState('')
  const [claimingPaid, setClaimingPaid] = useState(false)
  const [confirmingReceived, setConfirmingReceived] = useState(false)
  const [proofPreview, setProofPreview] = useState('')
  const [proofError, setProofError] = useState('')
  const [compressingProof, setCompressingProof] = useState(false)
  const [nowTick, setNowTick] = useState(() => new Date())
  const [bannerVoucherCopied, setBannerVoucherCopied] = useState(false)

  // Live ticker for Flash Sale countdown & store operating hours
  useEffect(() => {
    if (!menu) return
    const ms = menu.flashSaleEnabled ? 1000 : 30000
    const id = setInterval(() => setNowTick(new Date()), ms)
    return () => clearInterval(id)
  }, [menu?.flashSaleEnabled, menu?.storeHoursEnabled])

  useEffect(() => {
    setProofPreview('')
    setProofError('')
  }, [activeOrder?.id])

  // Keep orderHistory synced with activeOrder updates
  useEffect(() => {
    if (activeOrder?.id) {
      upsertOrderHistory(activeOrder)
    }
  }, [activeOrder?.id, activeOrder?.status, activeOrder?.total, activeOrder?.notes])

  // Refresh ongoing orders whenever the History drawer opens
  useEffect(() => {
    if (historyOpen) {
      refreshHistoryStatuses()
    }
  }, [historyOpen])

  // Listen for Barista Rush game reward voucher
  useEffect(() => {
    const onMessage = (e) => {
      if (e.data?.type === 'NAQANO_VOUCHER' && e.data?.code) {
        setVoucherInput(e.data.code)
        setVoucherMsg(`🎉 Voucher ${e.data.code} siap dipakai saat checkout!`)
        setGameOpen(false)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  // Fetch public menu strictly from Supabase
  useEffect(() => {
    if (!storeCode) {
      window.location.replace('/')
      return
    }
    fetchPublicMenu(storeCode).then((data) => {
      if (!data || data.notFound) {
        window.location.replace('/')
        return
      }
      setMenu(data)
      if (!mejaParam && !data.deliveryEnabled) {
        setOrderMode('takeaway')
      }
      setLoading(false)
    })
  }, [storeCode, mejaParam])

  // Generate dynamic QRIS image whenever customer has an active QRIS order
  useEffect(() => {
    if (!activeOrder || activeOrder.payment_method !== 'qris') {
      setQrisImgUrl('')
      return
    }
    const amount = Math.round(Number(activeOrder.total || 0))
    const qrisPayload = menu?.qrisNumber
      ? generateDynamicQRIS(menu.qrisNumber, amount)
      : `QRIS-DEMO|${menu?.shopName || 'NAQANO'}|${activeOrder.order_code}|RP${amount}`

    QRCode.toDataURL(qrisPayload, {
      width: 260,
      margin: 2,
      color: { dark: '#083344', light: '#ffffff' },
    })
      .then(setQrisImgUrl)
      .catch(() => setQrisImgUrl(''))
  }, [activeOrder?.id, activeOrder?.total, activeOrder?.payment_method, menu?.qrisNumber, menu?.shopName])

  // Real-time + 5s polling fallback for customer's active order progress
  useEffect(() => {
    if (!activeOrder?.id) return

    const syncLatest = async () => {
      const latest = await fetchSelfServiceOrderById(activeOrder.id)
      if (!latest) return
      setActiveOrder((prev) => {
        if (prev && (latest.status === 'ready' || latest.status === 'delivering') && prev.status !== latest.status) {
          playOrderChime()
        }
        localStorage.setItem(orderStorageKey, JSON.stringify(latest))
        return latest
      })
    }

    syncLatest()
    const poll = setInterval(syncLatest, 5000)

    const onVisible = () => {
      if (document.visibilityState === 'visible') syncLatest()
    }
    document.addEventListener('visibilitychange', onVisible)

    const unsub = subscribeSelfServiceOrders(storeCode, (payload) => {
      const row = payload.new
      if (row && row.id === activeOrder.id) {
        setActiveOrder((prev) => {
          if (prev && (row.status === 'ready' || row.status === 'delivering') && prev.status !== row.status) {
            playOrderChime()
          }
          localStorage.setItem(orderStorageKey, JSON.stringify(row))
          return row
        })
      }
    })

    return () => {
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      unsub()
    }
  }, [activeOrder?.id, storeCode, orderStorageKey])

  const storeStatus = useMemo(
    () => getStoreOpenStatus(menu, nowTick),
    [menu, nowTick]
  )

  const flashSale = useMemo(
    () => getFlashSaleState(menu, nowTick),
    [menu, nowTick]
  )

  const categories = useMemo(() => {
    if (!menu) return ['Semua']
    return ['Semua', ...menu.categories.map((c) => c.name)]
  }, [menu])

  const filteredProducts = useMemo(() => {
    if (!menu) return []
    const matched = menu.products.filter((p) => {
      const matchCat = activeCat === 'Semua' || p.category === activeCat
      const matchSearch =
        !search.trim() ||
        p.name.toLowerCase().includes(search.trim().toLowerCase())
      return matchCat && matchSearch
    })
    // Automatically bubble Flash Sale / discounted items to the very top!
    if (!flashSale.isActive) return matched
    return [...matched].sort((a, b) => {
      const aDisc = getProductPricing(a, flashSale).isDiscounted ? 1 : 0
      const bDisc = getProductPricing(b, flashSale).isDiscounted ? 1 : 0
      return bDisc - aDisc
    })
  }, [menu, activeCat, search, flashSale])

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    [cart]
  )

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  )

  const deliveryCalc = useMemo(() => {
    if (orderMode !== 'delivery' || addingMore) {
      return { fee: 0, isFree: true, outOfRange: false, label: '' }
    }
    return computeDeliveryFee(distanceKm, menu)
  }, [orderMode, addingMore, distanceKm, menu])

  const discountAmount = appliedVoucher?.discount || 0
  const grandTotal = Math.max(0, cartSubtotal + deliveryCalc.fee - discountAmount)

  function applyCoordinates(lat, lng) {
    setMapsUrl(`https://maps.google.com/?q=${lat},${lng}`)
    if (menu?.shopLat != null && menu?.shopLng != null) {
      const km = calculateDistanceKm(menu.shopLat, menu.shopLng, lat, lng)
      setDistanceKm(km)
    } else {
      setDistanceKm(1.0)
    }
    setGpsError('')
    setGpsFallbackOpen(false)
    setSkipGpsConfirmed(false)
    setGpsLoading(false)
  }

  function handleManualMapsInput(raw) {
    const val = raw.trim()
    setMapsUrl(val)
    setGpsError('')
    // Auto-extract lat,lng if customer pasted a Google Maps URL containing coordinates
    const m = val.match(/(?:@|[?&]q=|ll=|!3d)(-?\d{1,3}\.\d+)(?:,|!4d)(-?\d{1,3}\.\d+)/)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (!Number.isNaN(lat) && !Number.isNaN(lng) && menu?.shopLat != null && menu?.shopLng != null) {
        setDistanceKm(calculateDistanceKm(menu.shopLat, menu.shopLng, lat, lng))
      }
    }
  }

  function handleGetGps() {
    if (!navigator.geolocation) {
      setGpsError('Browser ini tidak mendukung GPS. Kamu bisa tempel link Google Maps di bawah.')
      setGpsFallbackOpen(true)
      return
    }
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setGpsError('GPS membutuhkan koneksi HTTPS. Kamu bisa tempel link Google Maps atau lanjut via konfirmasi WA.')
      setGpsFallbackOpen(true)
      return
    }
    setGpsError('')
    setGpsLoading(true)

    const onErrorFinal = (err) => {
      setGpsLoading(false)
      setGpsFallbackOpen(true)
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent || '')
      if (err?.code === 1) {
        setGpsError(
          isIOS
            ? 'Izin lokasi ditolak di Safari iPhone. Buka Pengaturan iPhone → Privasi & Keamanan → Layanan Lokasi → Situs Web Safari (pilih "Saat Menggunakan App"), atau pakai opsi manual di bawah.'
            : 'Izin lokasi ditolak oleh browser. Aktifkan izin lokasi lalu coba lagi, atau pakai opsi manual di bawah.'
        )
      } else if (err?.code === 3) {
        setGpsError('Sinyal GPS sedang lemah/timeout (biasanya di dalam ruangan). Coba lagi atau pakai opsi manual di bawah.')
      } else {
        setGpsError('Lokasi GPS belum terbaca di perangkat ini. Coba lagi atau pakai opsi manual di bawah.')
      }
    }

    // Attempt 1: High accuracy (reusing up to 60s cached CoreLocation fix for iOS Safari speed)
    navigator.geolocation.getCurrentPosition(
      (pos) => applyCoordinates(pos.coords.latitude, pos.coords.longitude),
      (err) => {
        // On iPhone Safari indoors, high-accuracy often times out (code 3) or is unavailable (code 2).
        // Automatically retry with Wi-Fi / cell-tower low-accuracy mode!
        if (err?.code === 2 || err?.code === 3) {
          navigator.geolocation.getCurrentPosition(
            (pos) => applyCoordinates(pos.coords.latitude, pos.coords.longitude),
            onErrorFinal,
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
          )
        } else {
          onErrorFinal(err)
        }
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    )
  }

  // Auto-apply voucher when Checkout opens if voucherInput was prefilled (e.g. from Promo Banner or Game)
  useEffect(() => {
    if (
      checkoutOpen &&
      !addingMore &&
      voucherInput.trim() &&
      (!appliedVoucher || appliedVoucher.code !== voucherInput.trim().toUpperCase()) &&
      cartSubtotal > 0
    ) {
      handleApplyVoucher()
    }
  }, [checkoutOpen, cartSubtotal])

  async function handleApplyVoucher() {
    const res = await validateVoucherCode(
      storeCode,
      voucherInput,
      cartSubtotal,
      menu?.gameVoucherTiers,
      menu?.gameVoucherMinSpend
    )
    if (res.valid) {
      setAppliedVoucher(res)
      setVoucherMsg(`${res.label} diterapkan`)
    } else {
      setAppliedVoucher(null)
      setVoucherMsg(res.message)
    }
  }

  function openProductOptions(prod) {
    if (!storeStatus.isOpen) return
    setSelectedProd(prod)
    setChosenTemp(prod.temp && prod.temp !== 'None' ? prod.temp : 'None')
    setChosenAddons([])
  }

  function confirmAddToCart() {
    if (!selectedProd || !storeStatus.isOpen) return
    const pricing = getProductPricing(selectedProd, flashSale)
    const addonTotal = chosenAddons.reduce((s, a) => s + Number(a.price || 0), 0)
    const unitPrice = pricing.finalPrice + addonTotal
    const key = `${selectedProd.id}-${chosenTemp}-${chosenAddons
      .map((a) => a.id)
      .sort()
      .join(',')}`

    setCart((prev) => {
      const existing = prev.find((i) => i.key === key)
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, qty: i.qty + 1 } : i))
      }
      return [
        ...prev,
        {
          key,
          productId: selectedProd.id,
          name: selectedProd.name,
          emoji: selectedProd.emoji || '☕',
          temp: chosenTemp,
          qty: 1,
          unitPrice,
          costPrice: selectedProd.costPrice || 0,
          selectedAddons: chosenAddons,
        },
      ]
    })
    setSelectedProd(null)
  }

  function updateQty(key, delta) {
    setCart((prev) =>
      prev
        .map((i) => (i.key === key ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    )
  }

  async function handleSelectPaymentProof(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setProofError('')
    setCompressingProof(true)
    try {
      const compressed = await compressPaymentProofImage(file)
      setProofPreview(compressed)
    } catch (err) {
      setProofError(err.message || 'Gagal memproses foto bukti bayar')
      setProofPreview('')
    } finally {
      setCompressingProof(false)
      e.target.value = ''
    }
  }

  async function handleClaimQrisPaid() {
    if (!activeOrder || claimingPaid) return
    if (!proofPreview) {
      setProofError('Silakan upload foto / screenshot bukti bayar terlebih dahulu.')
      return
    }
    setProofError('')
    setClaimingPaid(true)
    try {
      const updated = await claimQrisPaid(activeOrder, proofPreview)
      if (updated) {
        setActiveOrder(updated)
        localStorage.setItem(orderStorageKey, JSON.stringify(updated))
        setProofPreview('')
      }
    } catch (err) {
      alert(`Gagal mengirim konfirmasi bayar: ${err.message}`)
    } finally {
      setClaimingPaid(false)
    }
  }

  async function handleSubmitOrder(e) {
    e.preventDefault()
    if (cart.length === 0) return
    if (!storeStatus.isOpen) {
      alert(storeStatus.message || 'Maaf, toko sedang tutup saat ini.')
      return
    }
    const hasLocationOrFallback =
      Boolean(mapsUrl && (distanceKm != null || mapsUrl.startsWith('http'))) ||
      skipGpsConfirmed
    if (orderMode === 'delivery' && !addingMore && !hasLocationOrFallback) {
      setGpsError('Titik lokasi GPS wajib diambil terlebih dahulu (atau gunakan opsi manual jika GPS HP bermasalah).')
      return
    }
    if (orderMode === 'delivery' && deliveryCalc.outOfRange) {
      alert(`Maaf, jarak lokasi (${distanceKm} km) melebihi batas maksimal delivery (${menu?.maxDeliveryKm} km).`)
      return
    }
    setSubmitting(true)
    try {
      // Auto-save customer contact & delivery location so repeat orders are instant!
      try {
        localStorage.setItem(
          profileStorageKey,
          JSON.stringify({
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            deliveryAddress: deliveryAddress.trim(),
            mapsUrl,
            distanceKm,
          })
        )
      } catch {
        // ignore storage quota errors
      }

      const canAppend =
        addingMore &&
        activeOrder &&
        activeOrder.status !== 'completed' &&
        activeOrder.status !== 'canceled'

      if (canAppend) {
        const updated = await appendItemsToSelfServiceOrder(
          activeOrder,
          cart,
          cartSubtotal,
          notes
        )
        setActiveOrder(updated)
        localStorage.setItem(orderStorageKey, JSON.stringify(updated))
      } else {
        const res = await createSelfServiceOrder({
          storeCode,
          orderMode,
          tableNo: orderMode === 'dine_in' ? tableNo : orderMode === 'delivery' ? 'Delivery' : 'Takeaway',
          customerName: customerName || activeOrder?.customer_name || 'Tamu',
          customerPhone,
          deliveryAddress,
          mapsUrl,
          distanceKm,
          deliveryFee: deliveryCalc.fee,
          voucherCode: appliedVoucher?.code || '',
          discountAmount,
          notes,
          paymentMethod,
          items: cart,
          total: grandTotal,
        })
        setActiveOrder(res.order)
        localStorage.setItem(orderStorageKey, JSON.stringify(res.order))
      }
      setCart([])
      setNotes('')
      setAppliedVoucher(null)
      setVoucherInput('')
      setVoucherMsg('')
      setAddingMore(false)
      setCheckoutOpen(false)
    } catch (err) {
      alert(`Gagal mengirim pesanan: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleConfirmOrderReceived() {
    if (!activeOrder || confirmingReceived) return
    setConfirmingReceived(true)
    try {
      const updated = await confirmOrderReceivedByCustomer(activeOrder)
      if (updated) {
        setActiveOrder(updated)
        localStorage.setItem(orderStorageKey, JSON.stringify(updated))
      }
    } catch (err) {
      alert(`Gagal konfirmasi pesanan diterima: ${err.message}`)
    } finally {
      setConfirmingReceived(false)
    }
  }

  function startNewOrder() {
    setActiveOrder(null)
    setAddingMore(false)
    localStorage.removeItem(orderStorageKey)
  }

  if (loading) {
    return (
      <div className="ss-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontWeight: 700, color: '#0097b2' }}>Memuat menu... ☕</div>
      </div>
    )
  }

  if (!storeCode || !menu || menu.notFound) {
    return null
  }

  const statusMeta =
    SELF_SERVICE_STATUS[activeOrder?.status] || SELF_SERVICE_STATUS.pending
  const isDeliveryOrder =
    activeOrder?.order_mode === 'delivery' ||
    activeOrder?.table_no === 'Delivery'

  const activeGameTiers = (menu.gameVoucherTiers || []).filter((t) => t.discount > 0)
  const tiersParam = activeGameTiers
    .map((t) => `${t.code}:${t.minPoints}:${t.discount}`)
    .join(',')
  const maxGameDiscount = activeGameTiers.reduce((m, t) => Math.max(m, t.discount), 0)
  const minGamePoints = activeGameTiers.length > 0 ? activeGameTiers[0].minPoints : 500

  const gameIframeSrc = `/game/index.html?shop=${encodeURIComponent(
    menu.shopName || 'NAQANO'
  )}&store=${encodeURIComponent(storeCode)}${tiersParam ? `&tiers=${encodeURIComponent(tiersParam)}` : ''}`

  return (
    <div className="ss-shell">
      <header className="ss-hero">
        <div className="ss-hero-inner">
          <div className="ss-hero-top">
            <div className="ss-brand">
              <img
                src={menu.shopLogo || '/game/assets/naqano-logo-cropped.png'}
                alt={menu.shopName}
                className="ss-logo"
              />
              <div>
                <div className="ss-shop-name">{menu.shopName}</div>
                <div className="ss-open-row">
                  <span
                    className="ss-live-dot"
                    style={{
                      background: storeStatus.isOpen ? undefined : '#ef4444',
                      boxShadow: storeStatus.isOpen ? undefined : '0 0 0 3px rgba(239,68,68,0.28)',
                    }}
                  />
                  <span className="ss-table-pill">
                    <Coffee size={11} />{' '}
                    {!storeStatus.isOpen
                      ? 'Toko Tutup'
                      : hasTableParam
                      ? `Meja ${tableNo}`
                      : 'Buka'}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                className="ss-game-btn"
                onClick={() => setHistoryOpen(true)}
                style={{ position: 'relative' }}
              >
                <ClipboardList size={14} /> Pesanan
                {orderHistory.filter(
                  (o) => o.status !== 'completed' && o.status !== 'canceled'
                ).length > 0 && (
                  <span
                    style={{
                      background: '#0f766e',
                      color: '#ffffff',
                      fontSize: 10,
                      fontWeight: 700,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 999,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                    }}
                  >
                    {
                      orderHistory.filter(
                        (o) => o.status !== 'completed' && o.status !== 'canceled'
                      ).length
                    }
                  </span>
                )}
              </button>
              {menu.gameEnabled && (
                <button className="ss-game-btn" onClick={() => setGameOpen(true)}>
                  <Gamepad2 size={14} /> Game
                </button>
              )}
            </div>
          </div>

          {!activeOrder && !addingMore && storeStatus.isOpen && menu.deliveryEnabled && (
            <div
              style={{
                marginTop: 8,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: '5px 10px',
                borderRadius: 999,
                background: 'rgba(15, 118, 110, 0.08)',
                border: '1px solid rgba(15, 118, 110, 0.16)',
                color: '#0f766e',
                fontSize: 11.5,
                fontWeight: 700,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <Bike size={13} style={{ flexShrink: 0 }} />
              <span>
                Gratis ongkir &lt; {menu.freeDeliveryRadiusKm} km • Luar radius {formatRp(menu.deliveryFee)}
              </span>
            </div>
          )}
        </div>
      </header>

      <main className="ss-main">
        {activeOrder && !addingMore ? (
          <div className="ss-tracker">
            <CheckCircle2 size={42} color="#16a34a" />
            <div style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', letterSpacing: '0.04em' }}>
              {isDeliveryOrder
                ? 'PESANAN DELIVERY'
                : `PESANAN DITERIMA • ${activeOrder.table_no}`}
            </div>
            <div className="ss-order-code">{activeOrder.order_code}</div>
            <div
              className="ss-status-badge"
              style={{ backgroundColor: statusMeta.color }}
            >
              {statusMeta.label}
            </div>

            {activeOrder.status !== 'canceled' && (() => {
              const isFinished =
                activeOrder.status === 'completed' || activeOrder.status === 'ready'
              const steps = [
                { step: 1, label: 'Diterima' },
                { step: 2, label: 'Diseduh' },
                { step: 3, label: isDeliveryOrder ? 'Diantar' : 'Siap Diambil' },
              ]
              return (
                <div className="ss-progress-stepper">
                  {steps.map((s, idx) => {
                    const isDone = statusMeta.step > s.step || isFinished
                    const isCurrent = !isFinished && statusMeta.step === s.step
                    const lineState =
                      statusMeta.step > s.step || isFinished
                        ? 'done'
                        : statusMeta.step === s.step
                        ? 'running'
                        : ''
                    return (
                      <div key={s.step} style={{ display: 'contents' }}>
                        <div
                          className={`ss-pstep ${
                            isDone ? 'done' : isCurrent ? 'active' : ''
                          }`}
                        >
                          <div className="ss-pstep-circle">
                            {isDone ? '✓' : s.step}
                          </div>
                          <span className="ss-pstep-label">{s.label}</span>
                        </div>
                        {idx < steps.length - 1 && (
                          <div className="ss-pstep-line">
                            <div className={`ss-pstep-line-fill ${lineState}`} />
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {/* Order Items Summary */}
            {Array.isArray(activeOrder.items) && activeOrder.items.length > 0 && (
              <div
                style={{
                  width: '100%',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 14,
                  padding: '10px 14px',
                  textAlign: 'left',
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 800, marginBottom: 6, color: '#083344' }}>
                  Ringkasan Pesanan ({activeOrder.items.reduce((s, i) => s + (i.qty || 1), 0)} item)
                </div>
                {activeOrder.items.map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 8,
                      padding: '4px 0',
                      color: '#334155',
                    }}
                  >
                    <div>
                      <div>
                        {it.qty}x {it.name}{' '}
                        {it.temp && it.temp !== 'None' ? `(${it.temp})` : ''}
                      </div>
                      {Array.isArray(it.selectedAddons) && it.selectedAddons.length > 0 && (
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 1 }}>
                          + {it.selectedAddons.map((a) => `${a.qty && a.qty > 1 ? `${a.qty}x ` : ''}${a.name}`).join(', ')}
                        </div>
                      )}
                    </div>
                    <strong style={{ whiteSpace: 'nowrap' }}>
                      {formatRp((it.unitPrice || it.price || 0) * (it.qty || 1))}
                    </strong>
                  </div>
                ))}
                {Number(activeOrder.delivery_fee || 0) > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '3px 0',
                      color: '#0097b2',
                      fontWeight: 700,
                    }}
                  >
                    <span>🛵 Ongkir Delivery</span>
                    <span>{formatRp(activeOrder.delivery_fee)}</span>
                  </div>
                )}
                {Number(activeOrder.discount_amount || 0) > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '3px 0',
                      color: '#10b981',
                      fontWeight: 700,
                    }}
                  >
                    <span>🎟️ Voucher ({activeOrder.voucher_code})</span>
                    <span>-{formatRp(activeOrder.discount_amount)}</span>
                  </div>
                )}
                {activeOrder.delivery_address && (
                  <div
                    style={{
                      marginTop: 6,
                      paddingTop: 6,
                      borderTop: '1px dashed #cbd5e1',
                      fontSize: 12,
                      color: '#475569',
                    }}
                  >
                    📍 <strong>Alamat:</strong> {activeOrder.delivery_address}
                  </div>
                )}
              </div>
            )}

            <p style={{ fontSize: 13, color: '#4b5563', maxWidth: 400, lineHeight: 1.5 }}>
              Terima kasih <strong>{activeOrder.customer_name}</strong>! Total pesananmu{' '}
              <strong>{formatRp(activeOrder.total)}</strong> (
              {activeOrder.payment_method === 'qris'
                ? 'QRIS'
                : activeOrder.payment_method === 'transfer'
                ? `Transfer Bank${menu?.bankName ? ` ${menu.bankName}` : ''}`
                : 'Bayar di Kasir / COD'}
              ).
            </p>

            {/* Transfer Bank Payment Card */}
            {activeOrder.payment_method === 'transfer' &&
              activeOrder.status !== 'canceled' &&
              (() => {
                const payStatus = getOrderPaymentStatus(activeOrder)
                const payMeta = PAYMENT_STATUS_META[payStatus]
                return (
                  <div
                    style={{
                      width: '100%',
                      background: '#ffffff',
                      border: '1px solid #d1d5db',
                      borderRadius: 14,
                      padding: '16px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: '4px 12px',
                        borderRadius: 999,
                        background: payMeta.bg,
                        color: payMeta.color,
                      }}
                    >
                      Status Pembayaran: {payMeta.label}
                    </div>

                    {payStatus !== 'paid' && (
                      <>
                        <div
                          style={{
                            width: '100%',
                            background: '#f9fafb',
                            border: '1px solid #e5e7eb',
                            borderRadius: 10,
                            padding: 12,
                            textAlign: 'left',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            fontSize: 13,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#111827' }}>
                            <Building2 size={15} color="#0f766e" />
                            <span>{menu?.bankName || 'Transfer Bank'}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontFamily: 'monospace', fontSize: 16, fontWeight: 700, color: '#111827' }}>
                              {menu?.bankAccount || '-'}
                            </span>
                            {menu?.bankAccount && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(menu.bankAccount)
                                  alert('Nomor rekening berhasil disalin')
                                }}
                                style={{
                                  border: '1px solid #d1d5db',
                                  background: '#ffffff',
                                  color: '#111827',
                                  borderRadius: 6,
                                  padding: '4px 9px',
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <Copy size={12} /> Salin
                              </button>
                            )}
                          </div>
                          {menu?.bankHolder && (
                            <div style={{ fontSize: 12, color: '#4b5563' }}>
                              a.n. <strong>{menu.bankHolder}</strong>
                            </div>
                          )}
                          <div style={{ fontSize: 12, color: '#4b5563', paddingTop: 4, borderTop: '1px dashed #d1d5db' }}>
                            Transfer tepat sebesar <strong style={{ color: '#0f766e' }}>{formatRp(activeOrder.total)}</strong>
                          </div>
                        </div>

                        {payStatus === 'unpaid' ? (
                          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div
                              style={{
                                width: '100%',
                                background: '#f8fafc',
                                border: '1.5px dashed #94a3b8',
                                borderRadius: 12,
                                padding: 12,
                                textAlign: 'center',
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                                Upload Bukti Transfer (Wajib)
                              </div>
                              {proofPreview ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                                  <img
                                    src={proofPreview}
                                    alt="Preview Bukti Transfer"
                                    style={{
                                      maxWidth: '100%',
                                      maxHeight: 220,
                                      borderRadius: 10,
                                      border: '1px solid #cbd5e1',
                                      objectFit: 'contain',
                                    }}
                                  />
                                  <label
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 5,
                                      fontSize: 12,
                                      fontWeight: 700,
                                      color: '#0f766e',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <Upload size={13} /> Ganti Foto Bukti
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={handleSelectPaymentProof}
                                      style={{ display: 'none' }}
                                    />
                                  </label>
                                </div>
                              ) : (
                                <label
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    background: '#ffffff',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 10,
                                    padding: '9px 14px',
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    color: '#0f172a',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Upload size={15} color="#0f766e" />
                                  {compressingProof ? 'Memproses Foto...' : 'Pilih / Foto Bukti Transfer'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleSelectPaymentProof}
                                    style={{ display: 'none' }}
                                  />
                                </label>
                              )}
                              {proofError && (
                                <div style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600, marginTop: 6 }}>
                                  {proofError}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              className="ss-submit-btn"
                              disabled={claimingPaid || compressingProof || !proofPreview}
                              onClick={handleClaimQrisPaid}
                              style={{
                                opacity: !proofPreview ? 0.55 : 1,
                              }}
                            >
                              {claimingPaid ? 'Mengirim Bukti Bayar...' : '✅ Kirim Bukti & Konfirmasi Transfer'}
                            </button>
                          </div>
                        ) : (
                          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                            <div style={{ fontSize: 12, color: '#1d4ed8', fontWeight: 600 }}>
                              Bukti transfer terkirim. Kasir sedang memverifikasi pesananmu.
                            </div>
                            {getOrderPaymentProof(activeOrder) && (
                              <img
                                src={getOrderPaymentProof(activeOrder)}
                                alt="Bukti Transfer"
                                style={{
                                  maxWidth: '100%',
                                  maxHeight: 180,
                                  borderRadius: 10,
                                  border: '1px solid #cbd5e1',
                                  objectFit: 'contain',
                                }}
                              />
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {payStatus === 'paid' && getOrderPaymentProof(activeOrder) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#047857', fontWeight: 600 }}>
                        <ImageIcon size={14} /> Pembayaran telah dikonfirmasi kasir
                      </div>
                    )}
                  </div>
                )
              })()}

            {/* Dynamic QRIS Payment Card */}
            {activeOrder.payment_method === 'qris' &&
              activeOrder.status !== 'canceled' &&
              (() => {
                const payStatus = getOrderPaymentStatus(activeOrder)
                const payMeta = PAYMENT_STATUS_META[payStatus]
                return (
                  <div
                    style={{
                      width: '100%',
                      background: '#ffffff',
                      border: '1px solid #d1d5db',
                      borderRadius: 14,
                      padding: '16px 14px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: '4px 12px',
                        borderRadius: 999,
                        background: payMeta.bg,
                        color: payMeta.color,
                      }}
                    >
                      Status Pembayaran: {payMeta.label}
                    </div>

                    {payStatus !== 'paid' && (
                      <>
                        {qrisImgUrl && (
                          <>
                            <img
                              src={qrisImgUrl}
                              alt="QRIS Pembayaran"
                              style={{
                                width: 210,
                                height: 210,
                                borderRadius: 12,
                                border: '1px solid #e2e8f0',
                              }}
                            />
                            <div style={{ fontSize: 12, color: '#475569' }}>
                              Scan / simpan QRIS di atas untuk bayar tepat{' '}
                              <strong>{formatRp(activeOrder.total)}</strong>
                              {!menu?.qrisNumber && (
                                <div style={{ fontSize: 11, color: '#d97706', marginTop: 4 }}>
                                  (QR Demo — isi Data QRIS di Pengaturan POS → Sinkronkan Menu)
                                </div>
                              )}
                            </div>
                            <a
                              href={qrisImgUrl}
                              download={`QRIS-${activeOrder.order_code}.png`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 12,
                                fontWeight: 700,
                                color: '#0097b2',
                                textDecoration: 'none',
                              }}
                            >
                              <Download size={14} /> Simpan Gambar QRIS
                            </a>
                          </>
                        )}

                        {payStatus === 'unpaid' ? (
                          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <div
                              style={{
                                width: '100%',
                                background: '#f8fafc',
                                border: '1.5px dashed #94a3b8',
                                borderRadius: 12,
                                padding: 12,
                                textAlign: 'center',
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 6 }}>
                                Upload Bukti Bayar QRIS (Wajib)
                              </div>
                              {proofPreview ? (
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                                  <img
                                    src={proofPreview}
                                    alt="Preview Bukti QRIS"
                                    style={{
                                      maxWidth: '100%',
                                      maxHeight: 220,
                                      borderRadius: 10,
                                      border: '1px solid #cbd5e1',
                                      objectFit: 'contain',
                                    }}
                                  />
                                  <label
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 5,
                                      fontSize: 12,
                                      fontWeight: 700,
                                      color: '#0f766e',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <Upload size={13} /> Ganti Foto Bukti
                                    <input
                                      type="file"
                                      accept="image/*"
                                      onChange={handleSelectPaymentProof}
                                      style={{ display: 'none' }}
                                    />
                                  </label>
                                </div>
                              ) : (
                                <label
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    background: '#ffffff',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: 10,
                                    padding: '9px 14px',
                                    fontSize: 12.5,
                                    fontWeight: 700,
                                    color: '#0f172a',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <Upload size={15} color="#0f766e" />
                                  {compressingProof ? 'Memproses Foto...' : 'Pilih / Screenshot Bukti QRIS'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={handleSelectPaymentProof}
                                    style={{ display: 'none' }}
                                  />
                                </label>
                              )}
                              {proofError && (
                                <div style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600, marginTop: 6 }}>
                                  {proofError}
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              className="ss-submit-btn"
                              disabled={claimingPaid || compressingProof || !proofPreview}
                              onClick={handleClaimQrisPaid}
                              style={{
                                background:
                                  'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                                opacity: !proofPreview ? 0.55 : 1,
                              }}
                            >
                              {claimingPaid
                                ? 'Mengirim Bukti Bayar...'
                                : '✅ Kirim Bukti & Konfirmasi Bayar QRIS'}
                            </button>
                          </div>
                        ) : (
                          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                            <div style={{ fontSize: 12, color: '#1d4ed8', fontWeight: 600 }}>
                              Bukti bayar QRIS terkirim. Kasir sedang memverifikasi pesananmu.
                            </div>
                            {getOrderPaymentProof(activeOrder) && (
                              <img
                                src={getOrderPaymentProof(activeOrder)}
                                alt="Bukti Bayar QRIS"
                                style={{
                                  maxWidth: '100%',
                                  maxHeight: 180,
                                  borderRadius: 10,
                                  border: '1px solid #cbd5e1',
                                  objectFit: 'contain',
                                }}
                              />
                            )}
                          </div>
                        )}
                      </>
                    )}
                    {payStatus === 'paid' && getOrderPaymentProof(activeOrder) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#047857', fontWeight: 600 }}>
                        <ImageIcon size={14} /> Pembayaran telah dikonfirmasi kasir
                      </div>
                    )}
                  </div>
                )
              })()}

            {/* Customer "Terima Pesanan" Button when order is Ready or Delivering */}
            {(activeOrder.status === 'ready' || activeOrder.status === 'delivering') && (
              <button
                type="button"
                className="ss-submit-btn"
                disabled={confirmingReceived}
                onClick={handleConfirmOrderReceived}
                style={{
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                }}
              >
                {confirmingReceived
                  ? 'Mengonfirmasi...'
                  : '✅ Terima Pesanan (Sudah Saya Terima)'}
              </button>
            )}

            {activeOrder.status === 'completed' && isOrderReceivedByCustomer(activeOrder) && (
              <div
                style={{
                  width: '100%',
                  background: '#ecfdf5',
                  border: '1px solid #6ee7b7',
                  color: '#047857',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 12.5,
                  fontWeight: 700,
                }}
              >
                ✅ Pesanan telah dikonfirmasi diterima. Selamat menikmati! ☕
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, width: '100%', flexWrap: 'wrap' }}>
              {activeOrder.status !== 'completed' &&
                activeOrder.status !== 'canceled' && (
                  <button
                    onClick={() => {
                      setCustomerName(activeOrder.customer_name || '')
                      setTableNo(activeOrder.table_no || initialTable)
                      setAddingMore(true)
                    }}
                    style={{
                      flex: 1,
                      border: '2px solid #0097b2',
                      background: 'rgba(0, 151, 178, 0.08)',
                      color: '#0097b2',
                      borderRadius: 14,
                      padding: '12px 14px',
                      fontSize: 14,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    ➕ Tambah Pesanan
                  </button>
                )}
              <button
                onClick={startNewOrder}
                style={{
                  flex: 1,
                  border: '1.5px solid #cbd5e1',
                  background: '#fff',
                  color: '#083344',
                  borderRadius: 14,
                  padding: '12px 14px',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Pesanan Baru
              </button>
            </div>

            {menu.gameEnabled && (
              <div className="ss-game-promo">
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: '#111827',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Gamepad2 size={16} color="#0f766e" /> Sambil Menunggu Pesanan
                </div>
                <p style={{ fontSize: 12.5, color: '#4b5563', lineHeight: 1.5 }}>
                  Main <strong>Barista Rush</strong> — mulai dari{' '}
                  <strong>{minGamePoints.toLocaleString('id-ID')} poin</strong> untuk dapat{' '}
                  <strong>Voucher Diskon hingga {formatRp(maxGameDiscount || 5000)}</strong>.
                </p>
                <button className="ss-submit-btn" onClick={() => setGameOpen(true)}>
                  Main Barista Rush
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Store Closed Banner */}
            {!storeStatus.isOpen && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1.5px solid #fca5a5',
                  borderRadius: 14,
                  padding: '12px 14px',
                  marginBottom: 12,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  color: '#991b1b',
                }}
              >
                <Store size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: 12.5, lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 2 }}>
                    Toko Sedang Tutup
                  </div>
                  <div>{storeStatus.message}</div>
                </div>
              </div>
            )}

            {/* Promo Banner (Configurable in POS Settings) */}
            {!addingMore &&
              menu.promoBannerEnabled &&
              (menu.promoBannerTitle || menu.promoBannerSubtitle) && (
                <div
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    background: 'linear-gradient(135deg, #064e3b 0%, #0f766e 55%, #0e7490 100%)',
                    color: '#ffffff',
                    borderRadius: 16,
                    padding: '14px 16px',
                    marginBottom: 12,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    boxShadow: '0 8px 22px rgba(15, 118, 110, 0.22)',
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: -28,
                      right: -20,
                      width: 110,
                      height: 110,
                      borderRadius: '50%',
                      background: 'radial-gradient(circle, rgba(253,224,71,0.28) 0%, rgba(253,224,71,0) 70%)',
                      pointerEvents: 'none',
                    }}
                  />
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      bottom: -36,
                      left: -16,
                      width: 96,
                      height: 96,
                      borderRadius: '50%',
                      background: 'radial-gradient(circle, rgba(153,246,228,0.22) 0%, rgba(153,246,228,0) 70%)',
                      pointerEvents: 'none',
                    }}
                  />
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11, minWidth: 0, position: 'relative', zIndex: 1 }}>
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        background: 'rgba(255,255,255,0.16)',
                        border: '1px solid rgba(255,255,255,0.24)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        marginTop: 2,
                      }}
                    >
                      <Sparkles size={17} color="#fde047" />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontSize: 9.5,
                          fontWeight: 800,
                          letterSpacing: '0.07em',
                          textTransform: 'uppercase',
                          background: 'rgba(253, 224, 71, 0.2)',
                          color: '#fef08a',
                          padding: '2px 7px',
                          borderRadius: 999,
                          marginBottom: 4,
                        }}
                      >
                        <Megaphone size={10} /> Promo Spesial
                      </div>
                      {menu.promoBannerTitle && (
                        <div style={{ fontSize: 14.5, fontWeight: 800, lineHeight: 1.25 }}>
                          {menu.promoBannerTitle}
                        </div>
                      )}
                      {menu.promoBannerSubtitle && (
                        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.9)', marginTop: 2, lineHeight: 1.4 }}>
                          {menu.promoBannerSubtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  {menu.promoBannerVoucherCode && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoucherInput(menu.promoBannerVoucherCode)
                        setVoucherMsg(`🎟️ Voucher ${menu.promoBannerVoucherCode} otomatis terpasang saat checkout!`)
                        setBannerVoucherCopied(true)
                        setTimeout(() => setBannerVoucherCopied(false), 2500)
                      }}
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        border: 'none',
                        background: bannerVoucherCopied
                          ? '#dcfce7'
                          : 'linear-gradient(135deg, #fef08a 0%, #facc15 100%)',
                        color: bannerVoucherCopied ? '#15803d' : '#0f172a',
                        borderRadius: 11,
                        padding: '8px 12px',
                        fontSize: 11.5,
                        fontWeight: 800,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
                      }}
                    >
                      <Tag size={12} />
                      {bannerVoucherCopied ? '✓ Terpasang' : `Pakai ${menu.promoBannerVoucherCode}`}
                    </button>
                  )}
                </div>
              )}

            {/* Flash Sale Live Countdown Banner or Upcoming Teaser */}
            {!addingMore && flashSale.isActive && (
              <div
                style={{
                  background: 'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
                  color: '#ffffff',
                  borderRadius: 14,
                  padding: '11px 14px',
                  marginBottom: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  boxShadow: '0 6px 18px rgba(234, 88, 12, 0.24)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Zap size={18} fill="#fef08a" color="#fef08a" style={{ flexShrink: 0 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, lineHeight: 1.2 }}>
                      {flashSale.title}
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.95 }}>
                      Menu diskon otomatis di urutan paling atas!
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    background: 'rgba(15, 23, 42, 0.28)',
                    borderRadius: 10,
                    padding: '5px 10px',
                    textAlign: 'center',
                    flexShrink: 0,
                  }}
                >
                  <div style={{ fontSize: 9.5, fontWeight: 700, opacity: 0.9, textTransform: 'uppercase' }}>
                    Berakhir dlm
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace' }}>
                    {flashSale.countdownText}
                  </div>
                </div>
              </div>
            )}

            {!addingMore && !flashSale.isActive && flashSale.isUpcomingToday && (
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  borderRadius: 12,
                  padding: '8px 12px',
                  marginBottom: 10,
                  fontSize: 12,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                <Zap size={14} color="#d97706" style={{ flexShrink: 0 }} />
                <span>
                  {flashSale.title} hari ini mulai pukul{' '}
                  <strong>{flashSale.start} – {flashSale.end}</strong>!
                </span>
              </div>
            )}

            {/* Quick Reorder Banner for returning customers */}
            {!addingMore && storeStatus.isOpen && orderHistory.length > 0 && (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e5e7eb',
                  borderRadius: 12,
                  padding: '10px 12px',
                  marginBottom: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#111827' }}>
                    Pesan lagi menu terakhirmu?
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: '#6b7280',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {Array.isArray(orderHistory[0]?.items)
                      ? orderHistory[0].items.map((i) => `${i.qty}x ${i.name}`).join(', ')
                      : orderHistory[0]?.order_code}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleReorder(orderHistory[0])}
                  style={{
                    border: 'none',
                    background: '#111827',
                    color: '#ffffff',
                    borderRadius: 8,
                    padding: '7px 11px',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  <RotateCcw size={12} /> Pesan Lagi
                </button>
              </div>
            )}

            {addingMore && activeOrder && (
              <div
                style={{
                  background: 'rgba(0, 151, 178, 0.1)',
                  border: '1.5px solid #0097b2',
                  borderRadius: 14,
                  padding: '10px 14px',
                  marginBottom: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                <span>
                  ➕ Menambah ke pesanan <strong>{activeOrder.order_code}</strong>
                </span>
                <button
                  onClick={() => setAddingMore(false)}
                  style={{
                    border: 'none',
                    background: '#0097b2',
                    color: '#fff',
                    borderRadius: 999,
                    padding: '5px 12px',
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Lihat Status
                </button>
              </div>
            )}

            <div className="ss-search-wrap">
              <Search size={17} className="ss-search-icon" />
              <input
                className="ss-search"
                placeholder="Cari kopi, matcha, makanan..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="ss-cats">
              {categories.map((cat) => (
                <button
                  key={cat}
                  className={`ss-cat-pill ${activeCat === cat ? 'active' : ''}`}
                  onClick={() => setActiveCat(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div
              className="ss-grid"
              style={
                !storeStatus.isOpen
                  ? { filter: 'grayscale(100%)', opacity: 0.78 }
                  : undefined
              }
            >
              {filteredProducts.map((prod) => {
                const qtyInCart = cart
                  .filter((i) => i.productId === prod.id)
                  .reduce((s, i) => s + i.qty, 0)
                const pricing = getProductPricing(prod, flashSale)
                return (
                  <div
                    key={prod.id}
                    className="ss-card"
                    style={
                      pricing.isDiscounted
                        ? { border: '1.5px solid #f59e0b', boxShadow: '0 4px 14px rgba(245, 158, 11, 0.14)' }
                        : undefined
                    }
                    onClick={() => openProductOptions(prod)}
                  >
                    <div className="ss-card-media">
                      <img
                        src={getProductImage(prod)}
                        alt={prod.name}
                        className="ss-card-img"
                        loading="lazy"
                      />
                      {pricing.isDiscounted && (
                        <span
                          style={{
                            position: 'absolute',
                            top: 8,
                            left: 8,
                            background: 'linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)',
                            color: '#ffffff',
                            fontSize: 10.5,
                            fontWeight: 800,
                            padding: '3px 7px',
                            borderRadius: 999,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                          }}
                        >
                          <Zap size={10} fill="#fef08a" color="#fef08a" />
                          {pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : 'PROMO'}
                        </span>
                      )}
                      {prod.temp && prod.temp !== 'None' && (
                        <span
                          className="ss-temp"
                          style={pricing.isDiscounted ? { top: 34 } : undefined}
                        >
                          {prod.temp === 'Ice' ? '🧊 Ice' : '🔥 Hot'}
                        </span>
                      )}
                      {qtyInCart > 0 && (
                        <span className="ss-card-qty-badge">{qtyInCart}</span>
                      )}
                    </div>
                    <div className="ss-card-body">
                      <div>
                        <div className="ss-cat-micro">{prod.category}</div>
                        <div className="ss-prod-name">{prod.name}</div>
                      </div>
                      <div className="ss-card-foot">
                        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
                          {pricing.isDiscounted && (
                            <span
                              style={{
                                fontSize: 10.5,
                                color: '#94a3b8',
                                textDecoration: 'line-through',
                                fontWeight: 600,
                              }}
                            >
                              {formatRp(pricing.basePrice)}
                            </span>
                          )}
                          <span
                            className="ss-price"
                            style={pricing.isDiscounted ? { color: '#ea580c' } : undefined}
                          >
                            {formatRp(pricing.finalPrice)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="ss-add-btn"
                          disabled={!storeStatus.isOpen}
                          style={!storeStatus.isOpen ? { opacity: 0.4, cursor: 'not-allowed' } : undefined}
                          onClick={(e) => {
                            e.stopPropagation()
                            openProductOptions(prod)
                          }}
                          aria-label={`Tambah ${prod.name}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </main>

      {(!activeOrder || addingMore) && storeStatus.isOpen && cartCount > 0 && (
        <div className="ss-cart-bar-wrap">
          <button className="ss-cart-bar" onClick={() => setCheckoutOpen(true)}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShoppingBag size={20} />
              <span className="ss-cart-count">{cartCount} item</span>
            </span>
            <span>
              {addingMore ? 'Tambahkan ke Pesanan' : 'Pesan Sekarang'} •{' '}
              {formatRp(cartSubtotal)}
            </span>
          </button>
        </div>
      )}

      {/* Product Options Modal */}
      {selectedProd && (
        <div className="ss-modal-bg" onClick={() => setSelectedProd(null)}>
          <div className="ss-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ss-modal-photo-wrap">
              <img
                src={getProductImage(selectedProd)}
                alt={selectedProd.name}
                className="ss-modal-photo"
              />
              <div className="ss-modal-photo-overlay">
                <div style={{ fontSize: 11, fontWeight: 600, opacity: 0.85, textTransform: 'uppercase' }}>
                  {selectedProd.category}
                </div>
                <div style={{ fontSize: 19, fontWeight: 700 }}>
                  {selectedProd.name}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600, color: '#99f6e4', display: 'flex', alignItems: 'center', gap: 8 }}>
                  {(() => {
                    const p = getProductPricing(selectedProd, flashSale)
                    return p.isDiscounted ? (
                      <>
                        <span style={{ textDecoration: 'line-through', opacity: 0.7, fontSize: 12 }}>
                          {formatRp(p.basePrice)}
                        </span>
                        <span style={{ color: '#fde047', fontWeight: 800 }}>
                          {formatRp(p.finalPrice)}
                        </span>
                      </>
                    ) : (
                      formatRp(p.basePrice)
                    )
                  })()}
                </div>
              </div>
              <button
                type="button"
                className="ss-close-btn"
                onClick={() => setSelectedProd(null)}
                aria-label="Tutup"
                style={{ position: 'absolute', top: 10, right: 10, zIndex: 5 }}
              >
                <X size={18} />
              </button>
            </div>

            {selectedProd.temp && selectedProd.temp !== 'None' && (
              <div className="ss-field">
                <label>Pilih Penyajian</label>
                <div className="ss-pay-row">
                  {['Ice', 'Hot'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`ss-pay-opt ${chosenTemp === t ? 'active' : ''}`}
                      onClick={() => setChosenTemp(t)}
                    >
                      {t === 'Ice' ? 'Iced' : 'Hot'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {menu?.addons?.length > 0 && (
              <div className="ss-field">
                <label>Tambah Add-On (Opsional)</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {menu.addons.map((addon) => {
                    const checked = chosenAddons.some((a) => a.id === addon.id)
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        className={`ss-pay-opt ${checked ? 'active' : ''}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                        onClick={() =>
                          setChosenAddons((prev) =>
                            checked
                              ? prev.filter((a) => a.id !== addon.id)
                              : [...prev, addon]
                          )
                        }
                      >
                        <span>{addon.name}</span>
                        <span>+{formatRp(addon.price)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <button className="ss-submit-btn" onClick={confirmAddToCart}>
              Tambah ke Keranjang •{' '}
              {formatRp(
                getProductPricing(selectedProd, flashSale).finalPrice +
                  chosenAddons.reduce((s, a) => s + Number(a.price || 0), 0)
              )}
            </button>
          </div>
        </div>
      )}

      {/* Checkout Drawer — Sticky Header & Bottom Submit, Scrollable Body */}
      {checkoutOpen && (
        <div className="ss-modal-bg" onClick={() => setCheckoutOpen(false)}>
          <form
            className="ss-modal ss-modal-checkout"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitOrder}
          >
            <div className="ss-modal-header-fixed">
              <div className="ss-modal-title">
                Konfirmasi {ORDER_MODE_LABELS[orderMode]}
              </div>
              <button
                type="button"
                className="ss-close-btn"
                onClick={() => setCheckoutOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="ss-modal-body-scroll">
              {/* Order Mode Selector inside Checkout Drawer */}
              {!addingMore && (
                <div className="ss-field">
                  <label>Pilih Jenis Pesanan</label>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: hasTableParam
                        ? menu.deliveryEnabled
                          ? 'repeat(3, 1fr)'
                          : 'repeat(2, 1fr)'
                        : menu.deliveryEnabled
                        ? 'repeat(2, 1fr)'
                        : '1fr',
                      gap: 8,
                    }}
                  >
                    {hasTableParam && (
                      <button
                        type="button"
                        className={`ss-pay-opt ${orderMode === 'dine_in' ? 'active' : ''}`}
                        onClick={() => setOrderMode('dine_in')}
                        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                      >
                        <Utensils size={14} /> Dine-In
                      </button>
                    )}
                    <button
                      type="button"
                      className={`ss-pay-opt ${orderMode === 'takeaway' ? 'active' : ''}`}
                      onClick={() => setOrderMode('takeaway')}
                      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                    >
                      <ShoppingBag size={14} /> Takeaway
                    </button>
                    {menu.deliveryEnabled && (
                      <button
                        type="button"
                        className={`ss-pay-opt ${orderMode === 'delivery' ? 'active' : ''}`}
                        onClick={() => setOrderMode('delivery')}
                        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                      >
                        <Bike size={14} /> Delivery
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {cart.map((item) => (
                <div
                  key={item.key}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingBottom: 8,
                    borderBottom: '1px solid #f1f5f9',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800 }}>
                      {item.emoji} {item.name}{' '}
                      {item.temp && item.temp !== 'None' ? `(${item.temp})` : ''}
                    </div>
                    {item.selectedAddons?.length > 0 && (
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        + {item.selectedAddons.map((a) => a.name).join(', ')}
                      </div>
                    )}
                    <div style={{ fontSize: 13, fontWeight: 700, color: '#0097b2' }}>
                      {formatRp(item.unitPrice * item.qty)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="ss-close-btn"
                      onClick={() => updateQty(item.key, -1)}
                    >
                      <Minus size={14} />
                    </button>
                    <strong style={{ minWidth: 18, textAlign: 'center' }}>
                      {item.qty}
                    </strong>
                    <button
                      type="button"
                      className="ss-close-btn"
                      onClick={() => updateQty(item.key, 1)}
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="ss-field">
              <label>Nama Kamu</label>
              <input
                required
                placeholder="Contoh: Budi"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />
            </div>

            {orderMode === 'dine_in' && (
              <div className="ss-field">
                <label>Nomor Meja</label>
                <input
                  required
                  value={tableNo}
                  onChange={(e) => setTableNo(e.target.value)}
                />
              </div>
            )}

            {(orderMode === 'delivery' || orderMode === 'takeaway') && (
              <div className="ss-field">
                <label>No. WhatsApp (untuk konfirmasi pesanan)</label>
                <input
                  required={orderMode === 'delivery'}
                  type="tel"
                  placeholder="0812xxxxxxxx"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
            )}

            {orderMode === 'delivery' && !addingMore && (
              <>
                <div className="ss-field">
                  <label>Alamat Pengantaran Lengkap + Patokan</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Jl. Mawar No. 12, pagar hitam sebelah minimarket..."
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                  />
                </div>

                <div className="ss-field">
                  <label>Titik Lokasi Pengantaran (Wajib)</label>
                  <button
                    type="button"
                    onClick={handleGetGps}
                    disabled={gpsLoading}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      border: `1.5px solid ${
                        gpsError
                          ? '#dc2626'
                          : distanceKm != null && mapsUrl
                          ? '#10b981'
                          : '#0097b2'
                      }`,
                      background:
                        gpsError
                          ? '#fef2f2'
                          : distanceKm != null && mapsUrl
                          ? '#ecfdf5'
                          : 'rgba(0, 151, 178, 0.08)',
                      color:
                        gpsError
                          ? '#dc2626'
                          : distanceKm != null && mapsUrl
                          ? '#047857'
                          : '#0097b2',
                      borderRadius: 12,
                      padding: '10px 12px',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    <MapPin size={16} />
                    {gpsLoading
                      ? 'Mengambil Lokasi GPS...'
                      : distanceKm != null && mapsUrl
                      ? `📍 Lokasi Terkunci (${distanceKm} km) — Update GPS`
                      : `📍 Ambil Lokasi GPS (Wajib • Gratis < ${menu?.freeDeliveryRadiusKm ?? 3} km)`}
                  </button>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      lineHeight: 1.45,
                      color:
                        gpsError || deliveryCalc.outOfRange
                          ? '#dc2626'
                          : deliveryCalc.needsGps
                          ? '#b45309'
                          : deliveryCalc.isFree
                          ? '#10b981'
                          : '#083344',
                    }}
                  >
                    {gpsError || deliveryCalc.label}
                  </div>

                  {gpsFallbackOpen && !(distanceKm != null && mapsUrl) && (
                    <div
                      style={{
                        marginTop: 6,
                        padding: 10,
                        borderRadius: 10,
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#334155' }}>
                        Alternatif jika GPS iPhone/Safari terkendala:
                      </div>
                      <input
                        type="url"
                        placeholder="Tempel link Google Maps / Shareloc (opsional)"
                        value={mapsUrl}
                        onChange={(e) => handleManualMapsInput(e.target.value)}
                      />
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12,
                          fontWeight: 600,
                          color: '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={skipGpsConfirmed}
                          onChange={(e) => {
                            setSkipGpsConfirmed(e.target.checked)
                            if (e.target.checked) setGpsError('')
                          }}
                        />
                        <span>Lanjut tanpa titik GPS (konfirmasi alamat &amp; ongkir via WA)</span>
                      </label>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Voucher Input */}
            {!addingMore && (
              <div className="ss-field">
                <label>Kode Voucher (Opsional)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    style={{ flex: 1, textTransform: 'uppercase' }}
                    placeholder="Mis. BARISTA5K"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={handleApplyVoucher}
                    style={{
                      border: 'none',
                      background: '#083344',
                      color: '#fff',
                      borderRadius: 12,
                      padding: '0 14px',
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Tag size={14} /> Pakai
                  </button>
                </div>
                {voucherMsg && (
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#083344' }}>
                    {voucherMsg}
                  </div>
                )}
              </div>
            )}

            <div className="ss-field">
              <label>Catatan (Opsional)</label>
              <textarea
                rows={2}
                placeholder="Less sugar, es sedikit..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* Sticky Footer: Subtotal & Total + Dropdown Payment Method + Submit */}
            </div>
            <div className="ss-modal-footer-fixed">
              <div
                style={{
                  background: '#f9fafb',
                  border: '1px solid #e5e7eb',
                  borderRadius: 10,
                  padding: '8px 12px',
                  fontSize: 12.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#4b5563' }}>
                  <span>Subtotal</span>
                  <strong style={{ color: '#111827' }}>{formatRp(cartSubtotal)}</strong>
                </div>
                {orderMode === 'delivery' && !addingMore && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      color: deliveryCalc.needsGps
                        ? '#b45309'
                        : deliveryCalc.isFree
                        ? '#15803d'
                        : '#4b5563',
                    }}
                  >
                    <span>Ongkir Delivery</span>
                    <strong>
                      {deliveryCalc.needsGps
                        ? 'Ambil GPS dulu'
                        : deliveryCalc.isFree
                        ? 'Gratis'
                        : formatRp(deliveryCalc.fee)}
                    </strong>
                  </div>
                )}
                {discountAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803d' }}>
                    <span>Diskon Voucher</span>
                    <strong>-{formatRp(discountAmount)}</strong>
                  </div>
                )}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    paddingTop: 5,
                    marginTop: 2,
                    borderTop: '1px solid #e5e7eb',
                    fontSize: 14,
                    fontWeight: 700,
                    color: '#111827',
                  }}
                >
                  <span>Total Bayar</span>
                  <span style={{ color: '#0f766e' }}>{formatRp(grandTotal)}</span>
                </div>
              </div>

              {!addingMore && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <label
                    htmlFor="ss-pay-select"
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: '#374151',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Pembayaran
                  </label>
                  <select
                    id="ss-pay-select"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    style={{
                      flex: 1,
                      border: '1px solid #d1d5db',
                      borderRadius: 8,
                      padding: '8px 10px',
                      fontSize: 13,
                      fontWeight: 600,
                      color: '#111827',
                      background: '#ffffff',
                      fontFamily: 'inherit',
                      outline: 'none',
                    }}
                  >
                    <option value="qris">QRIS (Scan Otomatis)</option>
                    {(menu?.bankAccount || menu?.bankName) && (
                      <option value="transfer">
                        Transfer Bank {menu.bankName ? `(${menu.bankName})` : ''}
                      </option>
                    )}
                    <option value="cash">
                      {orderMode === 'delivery' ? 'COD / Tunai' : 'Bayar di Kasir'}
                    </option>
                  </select>
                </div>
              )}

              <button
                className="ss-submit-btn"
                type="submit"
                disabled={submitting || deliveryCalc.outOfRange}
              >
                {submitting
                  ? 'Mengirim Pesanan...'
                  : `Kirim Pesanan • ${formatRp(grandTotal)}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Order History & Ongoing Orders Modal */}
      {historyOpen && (
        <div className="ss-modal-bg" onClick={() => setHistoryOpen(false)}>
          <div
            className="ss-modal ss-modal-checkout"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ss-modal-header-fixed">
              <div className="ss-modal-title">Pesanan Saya</div>
              <button
                type="button"
                className="ss-close-btn"
                onClick={() => setHistoryOpen(false)}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            <div className="ss-modal-body-scroll">
              {refreshingHistory && (
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  Memperbarui status pesanan...
                </div>
              )}

              {orderHistory.length === 0 ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '32px 16px',
                    color: '#6b7280',
                    fontSize: 13.5,
                  }}
                >
                  Belum ada riwayat pesanan di perangkat ini.
                </div>
              ) : (
                (() => {
                  const ongoingOrders = orderHistory.filter(
                    (o) => o.status !== 'completed' && o.status !== 'canceled'
                  )
                  const pastOrders = orderHistory.filter(
                    (o) => o.status === 'completed' || o.status === 'canceled'
                  )

                  const renderOrderCard = (ord, isOngoing) => {
                    const meta =
                      SELF_SERVICE_STATUS[ord.status] || SELF_SERVICE_STATUS.pending
                    const itemCount = Array.isArray(ord.items)
                      ? ord.items.reduce((s, i) => s + Number(i.qty || 1), 0)
                      : 0
                    const itemPreview = Array.isArray(ord.items)
                      ? ord.items.map((i) => `${i.qty}x ${i.name}`).join(', ')
                      : ''
                    const dateStr = ord.created_at
                      ? new Date(ord.created_at).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''

                    return (
                      <div
                        key={ord.id}
                        style={{
                          border: isOngoing
                            ? '1.5px solid #0f766e'
                            : '1px solid #e5e7eb',
                          background: isOngoing ? '#f0fdfa' : '#ffffff',
                          borderRadius: 12,
                          padding: 12,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <div>
                            <div
                              style={{
                                fontSize: 14,
                                fontWeight: 700,
                                color: '#111827',
                              }}
                            >
                              {ord.order_code} • {ord.table_no}
                            </div>
                            {dateStr && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: '#6b7280',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  marginTop: 2,
                                }}
                              >
                                <Clock size={11} /> {dateStr}
                              </div>
                            )}
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 9px',
                              borderRadius: 999,
                              background: meta.color,
                              color: '#ffffff',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {meta.label}
                          </span>
                        </div>

                        {itemPreview && (
                          <div
                            style={{
                              fontSize: 12.5,
                              color: '#374151',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {itemCount} item: {itemPreview}
                          </div>
                        )}

                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            paddingTop: 6,
                            borderTop: '1px solid rgba(0,0,0,0.06)',
                          }}
                        >
                          <strong
                            style={{
                              fontSize: 13.5,
                              color: '#111827',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatRp(ord.total)}
                          </strong>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveOrder(ord)
                                setAddingMore(false)
                                localStorage.setItem(
                                  orderStorageKey,
                                  JSON.stringify(ord)
                                )
                                setHistoryOpen(false)
                              }}
                              style={{
                                border: isOngoing
                                  ? 'none'
                                  : '1px solid #d1d5db',
                                background: isOngoing ? '#0f766e' : '#ffffff',
                                color: isOngoing ? '#ffffff' : '#111827',
                                borderRadius: 8,
                                padding: '6px 11px',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              {isOngoing ? 'Pantau Progres' : 'Lihat Detail'}
                            </button>
                            {!isOngoing && (
                              <button
                                type="button"
                                onClick={() => handleReorder(ord)}
                                style={{
                                  border: 'none',
                                  background: '#111827',
                                  color: '#ffffff',
                                  borderRadius: 8,
                                  padding: '6px 11px',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                }}
                              >
                                <RotateCcw size={12} /> Pesan Lagi
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  }

                  return (
                    <>
                      {ongoingOrders.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#0f766e',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                            }}
                          >
                            Sedang Berjalan ({ongoingOrders.length})
                          </div>
                          {ongoingOrders.map((o) => renderOrderCard(o, true))}
                        </div>
                      )}

                      {pastOrders.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#6b7280',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em',
                            }}
                          >
                            Riwayat Sebelumnya ({pastOrders.length})
                          </div>
                          {pastOrders.map((o) => renderOrderCard(o, false))}
                        </div>
                      )}
                    </>
                  )
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Barista Rush Game Modal */}
      {gameOpen && (
        <div className="ss-game-modal">
          <div className="ss-game-topbar">
            <span>🎮 {menu.shopName} — Barista Rush</span>
            <button
              onClick={() => setGameOpen(false)}
              style={{
                border: 'none',
                background: 'rgba(255,255,255,0.18)',
                color: '#fff',
                borderRadius: 8,
                padding: '6px 12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ✕ Kembali ke Pesanan
            </button>
          </div>
          <iframe
            src={gameIframeSrc}
            title="Barista Rush"
            className="ss-game-iframe"
          />
        </div>
      )}
    </div>
  )
}
