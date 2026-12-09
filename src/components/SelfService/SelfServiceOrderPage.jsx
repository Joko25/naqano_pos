import { useEffect, useMemo, useState } from 'react'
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
} from 'lucide-react'
import { formatRp } from '../../utils/format'
import {
  SELF_SERVICE_STATUS,
  createSelfServiceOrder,
  fetchPublicMenu,
  getStoreCode,
  playOrderChime,
  subscribeSelfServiceOrders,
} from '../../utils/selfService'
import './SelfService.css'

export default function SelfServiceOrderPage() {
  const params = new URLSearchParams(window.location.search)
  const initialTable = params.get('meja') || params.get('table') || 'Takeaway'
  const storeCode = getStoreCode()

  const [menu, setMenu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState('Semua')

  const [cart, setCart] = useState([])
  const [selectedProd, setSelectedProd] = useState(null)
  const [chosenTemp, setChosenTemp] = useState('Ice')
  const [chosenAddons, setChosenAddons] = useState([])

  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [tableNo, setTableNo] = useState(initialTable)
  const [notes, setNotes] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [submitting, setSubmitting] = useState(false)

  const [activeOrder, setActiveOrder] = useState(() => {
    try {
      const saved = sessionStorage.getItem('naqano_ss_active_order')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  const [gameOpen, setGameOpen] = useState(false)

  useEffect(() => {
    fetchPublicMenu(storeCode).then((data) => {
      setMenu(data)
      setLoading(false)
    })
  }, [storeCode])

  // Real-time status updates for customer's active order
  useEffect(() => {
    if (!activeOrder?.id) return
    const unsub = subscribeSelfServiceOrders(storeCode, (payload) => {
      const row = payload.new
      if (row && row.id === activeOrder.id) {
        if (row.status === 'ready' && activeOrder.status !== 'ready') {
          playOrderChime()
        }
        setActiveOrder(row)
        sessionStorage.setItem('naqano_ss_active_order', JSON.stringify(row))
      }
    })
    return unsub
  }, [activeOrder?.id, activeOrder?.status, storeCode])

  const categories = useMemo(() => {
    if (!menu) return ['Semua']
    const names = menu.categories.map((c) => c.name)
    return ['Semua', ...names]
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

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0),
    [cart]
  )

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.qty, 0),
    [cart]
  )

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

  async function handleSubmitOrder(e) {
    e.preventDefault()
    if (cart.length === 0) return
    setSubmitting(true)
    try {
      const res = await createSelfServiceOrder({
        storeCode,
        tableNo,
        customerName: customerName || 'Tamu',
        notes,
        paymentMethod,
        items: cart,
        total: cartTotal,
      })
      setActiveOrder(res.order)
      sessionStorage.setItem('naqano_ss_active_order', JSON.stringify(res.order))
      setCart([])
      setCheckoutOpen(false)
    } catch (err) {
      alert(`Gagal mengirim pesanan: ${err.message}`)
    } finally {
      setSubmitting(false)
    }
  }

  function startNewOrder() {
    setActiveOrder(null)
    sessionStorage.removeItem('naqano_ss_active_order')
  }

  if (loading) {
    return (
      <div className="ss-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontWeight: 700, color: '#0097b2' }}>Memuat menu NAQANO... ☕</div>
      </div>
    )
  }

  const statusMeta =
    SELF_SERVICE_STATUS[activeOrder?.status] || SELF_SERVICE_STATUS.pending

  return (
    <div className="ss-shell">
      <header className="ss-header">
        <div className="ss-header-inner">
          <div className="ss-brand">
            <img
              src={menu?.shopLogo || '/game/assets/naqano-logo-cropped.png'}
              alt={menu?.shopName || 'NAQANO'}
              className="ss-logo"
            />
            <div>
              <div className="ss-shop-name">{menu?.shopName || 'NAQANO Coffee'}</div>
              <div className="ss-table-pill">
                <Coffee size={12} /> Self-Service • Meja {tableNo}
              </div>
            </div>
          </div>

          <button className="ss-game-btn" onClick={() => setGameOpen(true)}>
            <Gamepad2 size={16} /> Main Game
          </button>
        </div>
      </header>

      <main className="ss-main">
        {activeOrder ? (
          <div className="ss-tracker">
            <CheckCircle2 size={46} color="#10b981" />
            <div style={{ fontSize: 13, fontWeight: 700, color: '#64748b' }}>
              PESANAN DITERIMA • MEJA {activeOrder.table_no}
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
                  { step: 3, label: 'Siap Diambil!' },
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
            <p style={{ fontSize: 13, color: '#475569', maxWidth: 400, lineHeight: 1.5 }}>
              Terima kasih <strong>{activeOrder.customer_name}</strong>! Total pesananmu{' '}
              <strong>{formatRp(activeOrder.total)}</strong> (
              {activeOrder.payment_method === 'qris' ? 'QRIS' : 'Bayar di Kasir'}).
              Tunjukkan kode <strong>{activeOrder.order_code}</strong> ke kasir ya!
            </p>

            <div className="ss-game-promo">
              <div style={{ fontSize: 15, fontWeight: 800, color: '#083344', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={18} color="#0097b2" /> Sambil Menunggu Kopi Diseduh...
              </div>
              <p style={{ fontSize: 13, color: '#475569' }}>
                Yuk bantu <strong>mbakRista</strong> meracik pesanan di mini-game{' '}
                <strong>NAQANO Barista Rush</strong>!
              </p>
              <button className="ss-submit-btn" onClick={() => setGameOpen(true)}>
                🎮 Main NAQANO Barista Rush Sekarang!
              </button>
            </div>

            <button
              onClick={startNewOrder}
              style={{
                border: '1.5px solid #cbd5e1',
                background: '#fff',
                color: '#083344',
                borderRadius: 12,
                padding: '10px 18px',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              + Buat Pesanan Lagi
            </button>
          </div>
        ) : (
          <>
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
              {filteredProducts.map((prod) => (
                <div key={prod.id} className="ss-card">
                  <div>
                    <div className="ss-card-top">
                      <span className="ss-emoji">{prod.emoji || '☕'}</span>
                      {prod.temp && prod.temp !== 'None' && (
                        <span className="ss-temp">{prod.temp}</span>
                      )}
                    </div>
                    <div className="ss-prod-name" style={{ marginTop: 8 }}>
                      {prod.name}
                    </div>
                  </div>
                  <div className="ss-card-foot">
                    <span className="ss-price">{formatRp(prod.priceDirect)}</span>
                    <button
                      className="ss-add-btn"
                      onClick={() => openProductOptions(prod)}
                      aria-label={`Tambah ${prod.name}`}
                    >
                      +
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {!activeOrder && cartCount > 0 && (
        <div className="ss-cart-bar-wrap">
          <button className="ss-cart-bar" onClick={() => setCheckoutOpen(true)}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShoppingBag size={20} />
              <span className="ss-cart-count">{cartCount} item</span>
            </span>
            <span>Pesan Sekarang • {formatRp(cartTotal)}</span>
          </button>
        </div>
      )}

      {/* Product Options Modal */}
      {selectedProd && (
        <div className="ss-modal-bg" onClick={() => setSelectedProd(null)}>
          <div className="ss-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ss-modal-head">
              <div className="ss-modal-title">
                {selectedProd.emoji || '☕'} {selectedProd.name}
              </div>
              <button className="ss-close-btn" onClick={() => setSelectedProd(null)}>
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
              <div className="ss-modal-title">Konfirmasi Pesanan</div>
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
                    <strong style={{ minWidth: 18, textAlign: 'center' }}>{item.qty}</strong>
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

            <div className="ss-field">
              <label>Nomor Meja / Takeaway</label>
              <input
                value={tableNo}
                onChange={(e) => setTableNo(e.target.value)}
              />
            </div>

            <div className="ss-field">
              <label>Catatan (Opsional)</label>
              <textarea
                rows={2}
                placeholder="Less sugar, es sedikit..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="ss-field">
              <label>Metode Pembayaran</label>
              <div className="ss-pay-row">
                <button
                  type="button"
                  className={`ss-pay-opt ${paymentMethod === 'cash' ? 'active' : ''}`}
                  onClick={() => setPaymentMethod('cash')}
                >
                  💵 Bayar di Kasir
                </button>
                <button
                  type="button"
                  className={`ss-pay-opt ${paymentMethod === 'qris' ? 'active' : ''}`}
                  onClick={() => setPaymentMethod('qris')}
                >
                  📱 QRIS
                </button>
              </div>
            </div>

            <button className="ss-submit-btn" type="submit" disabled={submitting}>
              {submitting
                ? 'Mengirim Pesanan...'
                : `Kirim Pesanan • ${formatRp(cartTotal)}`}
            </button>
          </form>
        </div>
      )}

      {/* Embedded Barista Rush Game Modal */}
      {gameOpen && (
        <div className="ss-game-modal">
          <div className="ss-game-topbar">
            <span>🎮 NAQANO Barista Rush — Sambil Menunggu Pesanan</span>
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
            src="/game/index.html"
            title="NAQANO Barista Rush"
            className="ss-game-iframe"
          />
        </div>
      )}
    </div>
  )
}
