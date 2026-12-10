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
  computeDeliveryFee,
  createSelfServiceOrder,
  fetchPublicMenu,
  fetchSelfServiceOrderById,
  getOrderPaymentStatus,
  playOrderChime,
  subscribeSelfServiceOrders,
  validateVoucherCode,
} from '../../utils/selfService'
import './SelfService.css'

export default function SelfServiceOrderPage() {
  const params = new URLSearchParams(window.location.search)
  const mejaParam = params.get('meja') || params.get('table') || ''
  const initialTable = mejaParam || 'Takeaway'
  const storeCode = (params.get('store') || '').trim().toLowerCase()

  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState('Semua')

  // Order Mode: dine_in | takeaway | delivery
  const [orderMode, setOrderMode] = useState(mejaParam ? 'dine_in' : 'delivery')

  const [cart, setCart] = useState([])
  const [selectedProd, setSelectedProd] = useState(null)
  const [chosenTemp, setChosenTemp] = useState('Ice')
  const [chosenAddons, setChosenAddons] = useState([])

  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [tableNo, setTableNo] = useState(initialTable)
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [mapsUrl, setMapsUrl] = useState('')
  const [distanceKm, setDistanceKm] = useState(null)
  const [gpsLoading, setGpsLoading] = useState(false)
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('qris')
  const [submitting, setSubmitting] = useState(false)

  // Voucher state
  const [voucherInput, setVoucherInput] = useState('')
  const [appliedVoucher, setAppliedVoucher] = useState(null)
  const [voucherMsg, setVoucherMsg] = useState('')

  const orderStorageKey = `naqano_ss_active_order_${storeCode}`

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
    if (
      !activeOrder ||
      activeOrder.payment_method !== 'qris' ||
      !menu?.qrisNumber
    ) {
      setQrisImgUrl('')
      return
    }
    const dynamicPayload = generateDynamicQRIS(
      menu.qrisNumber,
      Math.round(Number(activeOrder.total || 0))
    )
    QRCode.toDataURL(dynamicPayload, {
      width: 260,
      margin: 2,
      color: { dark: '#083344', light: '#ffffff' },
    })
      .then(setQrisImgUrl)
      .catch(() => setQrisImgUrl(''))
  }, [activeOrder?.id, activeOrder?.total, activeOrder?.payment_method, menu?.qrisNumber])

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

  const categories = useMemo(() => {
    if (!menu) return ['Semua']
    return ['Semua', ...menu.categories.map((c) => c.name)]
  }, [menu])

  const filteredProducts = useMemo(() => {
    if (!menu) return []
    return menu.products.filter((p) => {
      const matchCat = activeCat === 'Semua' || p.category === activeCat
      const matchSearch =
        !search.trim() ||
        p.name.toLowerCase().includes(search.trim().toLowerCase())
      return matchCat && matchSearch
    })
  }, [menu, activeCat, search])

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

  function handleGetGps() {
    if (!navigator.geolocation) {
      alert('Browser kamu tidak mendukung GPS.')
      return
    }
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setMapsUrl(`https://maps.google.com/?q=${lat},${lng}`)
        if (menu?.shopLat != null && menu?.shopLng != null) {
          const km = calculateDistanceKm(menu.shopLat, menu.shopLng, lat, lng)
          setDistanceKm(km)
        } else {
          setDistanceKm(1.0)
        }
        setGpsLoading(false)
      },
      () => {
        alert('Gagal mengambil lokasi GPS. Pastikan izin lokasi diaktifkan.')
        setGpsLoading(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function handleApplyVoucher() {
    const res = await validateVoucherCode(storeCode, voucherInput, cartSubtotal)
    if (res.valid) {
      setAppliedVoucher(res)
      setVoucherMsg(`✅ ${res.label} diterapkan!`)
    } else {
      setAppliedVoucher(null)
      setVoucherMsg(`❌ ${res.message}`)
    }
  }

  function openProductOptions(prod) {
    setSelectedProd(prod)
    setChosenTemp(prod.temp && prod.temp !== 'None' ? prod.temp : 'None')
    setChosenAddons([])
  }

  function confirmAddToCart() {
    if (!selectedProd) return
    const addonTotal = chosenAddons.reduce((s, a) => s + Number(a.price || 0), 0)
    const unitPrice = Number(selectedProd.priceDirect || 0) + addonTotal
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

  async function handleClaimQrisPaid() {
    if (!activeOrder || claimingPaid) return
    setClaimingPaid(true)
    try {
      const updated = await claimQrisPaid(activeOrder)
      if (updated) {
        setActiveOrder(updated)
        localStorage.setItem(orderStorageKey, JSON.stringify(updated))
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
    if (orderMode === 'delivery' && deliveryCalc.outOfRange) {
      alert(`Maaf, jarak lokasi (${distanceKm} km) melebihi batas maksimal delivery (${menu?.maxDeliveryKm} km).`)
      return
    }
    setSubmitting(true)
    try {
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

  const gameIframeSrc = `/game/index.html?shop=${encodeURIComponent(
    menu.shopName || 'NAQANO'
  )}&store=${encodeURIComponent(storeCode)}`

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
                  <span className="ss-live-dot" />
                  <span className="ss-table-pill">
                    <Coffee size={11} />{' '}
                    {orderMode === 'dine_in'
                      ? `Meja ${tableNo}`
                      : ORDER_MODE_LABELS[orderMode]}
                  </span>
                </div>
              </div>
            </div>

            {menu.gameEnabled && (
              <button className="ss-game-btn" onClick={() => setGameOpen(true)}>
                <Gamepad2 size={15} /> Game 🎁
              </button>
            )}
          </div>

          {!activeOrder && !addingMore && (
            <div
              className="ss-mode-switch"
              style={{
                gridTemplateColumns: menu.deliveryEnabled
                  ? 'repeat(3, 1fr)'
                  : 'repeat(2, 1fr)',
              }}
            >
              <button
                type="button"
                className={`ss-mode-btn ${orderMode === 'dine_in' ? 'active' : ''}`}
                onClick={() => setOrderMode('dine_in')}
              >
                🍽️ Dine-In
              </button>
              <button
                type="button"
                className={`ss-mode-btn ${orderMode === 'takeaway' ? 'active' : ''}`}
                onClick={() => setOrderMode('takeaway')}
              >
                🛍️ Takeaway
              </button>
              {menu.deliveryEnabled && (
                <button
                  type="button"
                  className={`ss-mode-btn ${orderMode === 'delivery' ? 'active' : ''}`}
                  onClick={() => setOrderMode('delivery')}
                >
                  🛵 Delivery
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="ss-main">
        {activeOrder && !addingMore ? (
          <div className="ss-tracker">
            <CheckCircle2 size={46} color="#10b981" />
            <div style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>
              {isDeliveryOrder
                ? 'PESANAN DELIVERY 🛵'
                : `PESANAN DITERIMA • ${activeOrder.table_no}`}
            </div>
            <div className="ss-order-code">{activeOrder.order_code}</div>
            <div
              className="ss-status-badge"
              style={{ backgroundColor: statusMeta.color }}
            >
              {statusMeta.label}
            </div>

            {activeOrder.status !== 'canceled' && (
              <div className="ss-stepper">
                {[
                  { step: 1, label: 'Diterima' },
                  { step: 2, label: 'Diseduh ☕' },
                  {
                    step: 3,
                    label: isDeliveryOrder ? 'Diantar 🛵' : 'Siap Diambil!',
                  },
                ].map((s) => {
                  const isDone = statusMeta.step > s.step
                  const isCurrent = statusMeta.step === s.step
                  return (
                    <div
                      key={s.step}
                      className={`ss-step ${isDone ? 'done' : isCurrent ? 'active' : ''}`}
                    >
                      <div className="ss-step-dot">{isDone ? '✓' : s.step}</div>
                      <span>{s.label}</span>
                    </div>
                  )
                })}
              </div>
            )}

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
                      padding: '3px 0',
                      color: '#334155',
                    }}
                  >
                    <span>
                      {it.qty}x {it.name}{' '}
                      {it.temp && it.temp !== 'None' ? `(${it.temp})` : ''}
                    </span>
                    <strong>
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

            <p style={{ fontSize: 13, color: '#475569', maxWidth: 400, lineHeight: 1.5 }}>
              Terima kasih <strong>{activeOrder.customer_name}</strong>! Total pesananmu{' '}
              <strong>{formatRp(activeOrder.total)}</strong> (
              {activeOrder.payment_method === 'qris' ? 'QRIS' : 'Bayar di Kasir / COD'}).
            </p>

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
                      border: '2px solid #0097b2',
                      borderRadius: 18,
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
                        {qrisImgUrl ? (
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
                        ) : (
                          <div style={{ fontSize: 12, color: '#64748b' }}>
                            Scan QRIS di meja kasir sesuai total{' '}
                            <strong>{formatRp(activeOrder.total)}</strong>.
                          </div>
                        )}

                        {payStatus === 'unpaid' && (
                          <button
                            type="button"
                            className="ss-submit-btn"
                            disabled={claimingPaid}
                            onClick={handleClaimQrisPaid}
                            style={{
                              background:
                                'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                            }}
                          >
                            {claimingPaid
                              ? 'Mengirim Konfirmasi...'
                              : '✅ Saya Sudah Bayar QRIS'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )
              })()}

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
                    fontSize: 15,
                    fontWeight: 800,
                    color: '#083344',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Sparkles size={18} color="#0097b2" /> Sambil Menunggu Pesanan...
                </div>
                <p style={{ fontSize: 13, color: '#475569' }}>
                  Main <strong>Barista Rush</strong> — tembus{' '}
                  <strong>1.500 poin</strong> buat dapat{' '}
                  <strong>Voucher Diskon Rp 5.000! 🎁</strong>
                </p>
                <button className="ss-submit-btn" onClick={() => setGameOpen(true)}>
                  🎮 Main Barista Rush Sekarang!
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Free Delivery Promo Strip */}
            {!addingMore && orderMode === 'delivery' && menu.deliveryEnabled && (
              <div className="ss-promo-banner">
                <span>🛵</span>
                <span>
                  <strong>GRATIS ONGKIR</strong> jarak &lt; {menu.freeDeliveryRadiusKm} km! Di atas itu flat{' '}
                  <strong>{formatRp(menu.deliveryFee)}</strong> (maks. {menu.maxDeliveryKm} km).
                </span>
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

            <div className="ss-grid">
              {filteredProducts.map((prod) => {
                const qtyInCart = cart
                  .filter((i) => i.productId === prod.id)
                  .reduce((s, i) => s + i.qty, 0)
                return (
                  <div
                    key={prod.id}
                    className="ss-card"
                    onClick={() => openProductOptions(prod)}
                  >
                    <div className="ss-card-media">
                      <img
                        src={getProductImage(prod)}
                        alt={prod.name}
                        className="ss-card-img"
                        loading="lazy"
                      />
                      {prod.temp && prod.temp !== 'None' && (
                        <span className="ss-temp">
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
                        <span className="ss-price">{formatRp(prod.priceDirect)}</span>
                        <button
                          type="button"
                          className="ss-add-btn"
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

      {(!activeOrder || addingMore) && cartCount > 0 && (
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
              <button
                type="button"
                className="ss-close-btn"
                onClick={() => setSelectedProd(null)}
                style={{ position: 'absolute', top: 10, right: 10 }}
              >
                <X size={18} />
              </button>
              <div className="ss-modal-photo-overlay">
                <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.85, textTransform: 'uppercase' }}>
                  {selectedProd.category}
                </div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {selectedProd.name}
                </div>
                <div style={{ fontSize: 14, fontWeight: 700, color: '#5eead4' }}>
                  {formatRp(selectedProd.priceDirect)}
                </div>
              </div>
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
                      {t === 'Ice' ? '🧊 Iced' : '🔥 Hot'}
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
                Number(selectedProd.priceDirect || 0) +
                  chosenAddons.reduce((s, a) => s + Number(a.price || 0), 0)
              )}
            </button>
          </div>
        </div>
      )}

      {/* Checkout Drawer */}
      {checkoutOpen && (
        <div className="ss-modal-bg" onClick={() => setCheckoutOpen(false)}>
          <form
            className="ss-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitOrder}
          >
            <div className="ss-modal-head">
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
                  <button
                    type="button"
                    onClick={handleGetGps}
                    disabled={gpsLoading}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      border: '1.5px solid #0097b2',
                      background: 'rgba(0, 151, 178, 0.08)',
                      color: '#0097b2',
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
                      : distanceKm != null
                      ? `📍 Lokasi Terkunci (${distanceKm} km) — Update GPS`
                      : '📍 Ambil Lokasi GPS (Cek Gratis Ongkir < 3 km)'}
                  </button>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: deliveryCalc.outOfRange
                        ? '#ef4444'
                        : deliveryCalc.isFree
                        ? '#10b981'
                        : '#083344',
                    }}
                  >
                    {deliveryCalc.label}
                  </div>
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

            {!addingMore && (
              <div className="ss-field">
                <label>Metode Pembayaran</label>
                <div className="ss-pay-row">
                  <button
                    type="button"
                    className={`ss-pay-opt ${paymentMethod === 'qris' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('qris')}
                  >
                    📱 QRIS
                  </button>
                  <button
                    type="button"
                    className={`ss-pay-opt ${paymentMethod === 'cash' ? 'active' : ''}`}
                    onClick={() => setPaymentMethod('cash')}
                  >
                    💵 {orderMode === 'delivery' ? 'COD / Tunai' : 'Bayar di Kasir'}
                  </button>
                </div>
              </div>
            )}

            {/* Price Breakdown */}
            <div
              style={{
                background: '#f8fafc',
                borderRadius: 12,
                padding: '10px 12px',
                fontSize: 13,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <strong>{formatRp(cartSubtotal)}</strong>
              </div>
              {orderMode === 'delivery' && !addingMore && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: deliveryCalc.isFree ? '#10b981' : '#083344' }}>
                  <span>Ongkir Delivery</span>
                  <strong>{deliveryCalc.isFree ? 'GRATIS 🎉' : formatRp(deliveryCalc.fee)}</strong>
                </div>
              )}
              {discountAmount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#10b981' }}>
                  <span>Diskon Voucher</span>
                  <strong>-{formatRp(discountAmount)}</strong>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: 6,
                  borderTop: '1px solid #e2e8f0',
                  fontSize: 15,
                  fontWeight: 800,
                }}
              >
                <span>Total Bayar</span>
                <span style={{ color: '#0097b2' }}>{formatRp(grandTotal)}</span>
              </div>
            </div>

            <button
              className="ss-submit-btn"
              type="submit"
              disabled={submitting || deliveryCalc.outOfRange}
            >
              {submitting
                ? 'Mengirim Pesanan...'
                : `Kirim Pesanan • ${formatRp(grandTotal)}`}
            </button>
          </form>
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
