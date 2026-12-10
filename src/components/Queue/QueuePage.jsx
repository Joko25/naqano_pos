import { useState, useEffect } from 'react'
import { db, getAllSettings } from '../../db'
import { formatRp, formatDateTime, ORDER_STATUS_LABELS, PAYMENT_LABELS, ORDER_TYPE_LABELS, PLATFORM_LABELS } from '../../utils/format'
import { executePrintReceipt } from '../../utils/print'
import { Clock, CheckCircle2, Loader2, Coffee, CreditCard, User, Edit2, Printer, Banknote, XCircle, Smartphone } from 'lucide-react'
import { useCartStore } from '../../store/cartStore'
import { toast } from '../ui'
import PaymentModal from '../Payment/PaymentModal'
import {
  ORDER_MODE_LABELS,
  PAYMENT_STATUS_META,
  SELF_SERVICE_STATUS,
  fetchActiveSelfServiceOrders,
  getOrderPaymentStatus,
  getStoreCode,
  importSelfServiceOrderToPos,
  subscribeSelfServiceOrders,
  updateSelfServiceOrderStatus,
} from '../../utils/selfService'
import './Queue.css'

export default function QueuePage({ onNavigate }) {
  const [orders, setOrders] = useState([])
  const [ssOrders, setSsOrders] = useState([])
  const [busySsId, setBusySsId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [settings, setSettings] = useState({})
  const [showPayment, setShowPayment] = useState(false)
  const { loadTransaction, clearCart, getTotal, customerName } = useCartStore()
  const storeCode = getStoreCode()

  useEffect(() => {
    loadOrders()
    loadSelfService()
    getAllSettings().then(setSettings)
    const timer = setInterval(() => {
      loadOrders()
      loadSelfService()
    }, 10000)

    const unsub = subscribeSelfServiceOrders(storeCode, () => {
      loadSelfService()
    })

    return () => {
      clearInterval(timer)
      unsub()
    }
  }, [storeCode])

  async function loadSelfService() {
    const list = await fetchActiveSelfServiceOrders(storeCode)
    setSsOrders(list)
  }

  async function handleAcceptSelfService(ssOrder, isVerifiedPaid = false) {
    if (busySsId) return
    setBusySsId(ssOrder.id)
    try {
      await importSelfServiceOrderToPos(ssOrder, isVerifiedPaid)
      toast.success(
        isVerifiedPaid
          ? `Pesanan ${ssOrder.order_code} LUNAS QRIS & masuk antrean Barista! ☕`
          : `Pesanan ${ssOrder.order_code} masuk ke Antrean POS!`
      )
      await Promise.all([loadOrders(), loadSelfService()])
    } catch (err) {
      toast.error(`Gagal memproses pesanan: ${err.message}`)
    } finally {
      setBusySsId(null)
    }
  }

  async function handleUpdateSelfService(orderId, status) {
    if (busySsId) return
    setBusySsId(orderId)
    try {
      await updateSelfServiceOrderStatus(orderId, status)
      toast.success(`Status QR Order diubah ke: ${SELF_SERVICE_STATUS[status]?.label || status}`)
      await loadSelfService()
    } catch (err) {
      toast.error(`Gagal memperbarui status: ${err.message}`)
    } finally {
      setBusySsId(null)
    }
  }

  async function loadOrders() {
    try {
      const all = await db.transactions
        .where('status')
        .anyOf(['waiting_payment', 'on_process'])
        .toArray()

      const ids = all.map(o => o.id)
      const items = ids.length > 0
        ? await db.transactionItems.where('transactionId').anyOf(ids).toArray()
        : []

      const enriched = all.map(o => ({
        ...o,
        items: items.filter(i => i.transactionId === o.id)
      })).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))

      setOrders(enriched)
    } finally {
      setLoading(false)
    }
  }

  async function updateStatus(id, newStatus) {
    if (newStatus === 'canceled' && !window.confirm('Apakah Anda yakin ingin membatalkan pesanan ini?')) return
    await db.transactions.update(id, { status: newStatus })
    toast.success(newStatus === 'canceled' ? 'Pesanan telah dibatalkan' : `Pesanan diperbarui ke: ${ORDER_STATUS_LABELS[newStatus]}`)
    loadOrders()
  }

  async function editOrder(order, autoPay = false) {
    const cartItems = order.items.map(item => ({
      id: item.productId,
      productId: item.productId,
      name: item.name,
      emoji: item.emoji,
      temp: item.temp,
      qty: item.qty,
      priceDirect: item.price,
      priceOnline: item.price,
      costPrice: item.costPrice,
      variants: item.variants || [],
      selectedAddons: item.selectedAddons || []
    }))

    loadTransaction(order, cartItems, false)
    
    if (autoPay) {
      setShowPayment('select')
    } else {
      onNavigate('pos')
      toast.info('Mengedit pesanan #' + order.receiptNo.split('-')[1])
    }
  }

  function printReceipt(order) {
    const receiptData = {
      ...order,
      shopName: settings.shopName || 'Naqano Coffee',
      shopAddress: settings.shopAddress || '',
      shopPhone: settings.shopPhone || '',
      shopLogo: settings.shopLogo || '/logo.png',
      receiptFooter: settings.receiptFooter || 'Terima kasih!',
    }
    executePrintReceipt(receiptData, settings)
  }

  if (loading) return <div className="queue-loading"><Loader2 className="animate-spin" /> Memuat Antrean...</div>

  const waiting = orders.filter(o => o.status === 'waiting_payment')
  const processing = orders.filter(o => o.status === 'on_process')

  return (
    <div className="queue-page">
      <div className="queue-header">
        <h2 className="page-title"><Clock size={24} className="text-tosca" /> Antrean Pesanan</h2>
        <div className="queue-stats">
          {ssOrders.length > 0 && (
            <div className="stat-badge tosca cursor-pointer" onClick={() => document.getElementById('section-selfservice')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              <Smartphone size={14} />
              <span>{ssOrders.length} QR Self-Service</span>
            </div>
          )}
          <div className="stat-badge amber cursor-pointer" onClick={() => document.getElementById('section-cashier')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <CreditCard size={14} />
            <span>{waiting.length} Menunggu Bayar</span>
          </div>
          <div className="stat-badge tosca cursor-pointer" onClick={() => document.getElementById('section-barista')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <Coffee size={14} />
            <span>{processing.length} Sedang Proses</span>
          </div>
        </div>
      </div>

      {ssOrders.length > 0 && (
        <div className="queue-section" id="section-selfservice" style={{ marginBottom: 18 }}>
          <h3 className="section-title"><Smartphone size={18} /> Pesanan Self-Service (QR Meja)</h3>
          <div className="order-list">
            {ssOrders.map(order => {
              const st = SELF_SERVICE_STATUS[order.status] || SELF_SERVICE_STATUS.pending
              const payStatus = getOrderPaymentStatus(order)
              const payMeta = PAYMENT_STATUS_META[payStatus]
              const isDelivery = order.order_mode === 'delivery' || order.table_no === 'Delivery'
              const modeText = ORDER_MODE_LABELS[order.order_mode] || (isDelivery ? '🛵 Delivery' : `🍽️ Meja ${order.table_no}`)
              const cleanNotes = (order.notes || '').replace('[QRIS_PAID_CLAIMED]', '').trim()
              const waNumber = (order.customer_phone || '').replace(/[^0-9]/g, '').replace(/^0/, '62')
              return (
                <div key={order.id} className="order-card waiting" style={{ borderLeft: `4px solid ${st.color}` }}>
                  <div className="order-card-header">
                    <div className="order-receipt-no">
                      {order.order_code} • {modeText}{!isDelivery && order.order_mode === 'dine_in' ? ` (${order.table_no})` : ''}
                    </div>
                    <span style={{ fontSize: 12, fontWeight: 700, color: st.color }}>{st.label}</span>
                  </div>
                  <div className="order-meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 13, marginBottom: 8 }}>
                    <span>👤 {order.customer_name} ({order.payment_method === 'qris' ? '📱 QRIS' : isDelivery ? '💵 COD' : '💵 Kasir'})</span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: payMeta.bg,
                        color: payMeta.color,
                      }}
                    >
                      {payMeta.label}
                    </span>
                    <strong>{formatRp(order.total)}</strong>
                  </div>
                  {isDelivery && (order.delivery_address || order.customer_phone) && (
                    <div style={{ background: '#f0fdfa', border: '1px solid #99f6e4', borderRadius: 10, padding: '8px 10px', fontSize: 12, marginBottom: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {order.delivery_address && <div>📍 <strong>Alamat:</strong> {order.delivery_address}</div>}
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        {order.distance_km != null && <span>📏 {order.distance_km} km</span>}
                        <span>🛵 Ongkir: {Number(order.delivery_fee || 0) === 0 ? 'GRATIS' : formatRp(order.delivery_fee)}</span>
                        {order.maps_url && (
                          <a href={order.maps_url} target="_blank" rel="noreferrer" style={{ color: '#0284c7', fontWeight: 700 }}>
                            🗺️ Buka Maps
                          </a>
                        )}
                        {waNumber && (
                          <a
                            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`Halo ${order.customer_name}, pesanan ${order.order_code} dari kafe kami sudah diterima ya!`)}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#16a34a', fontWeight: 700 }}
                          >
                            💬 Chat WA
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="order-items-list" style={{ fontSize: 13, marginBottom: 10 }}>
                    {(order.items || []).map((it, idx) => (
                      <div key={idx}>• {it.qty}x {it.name} {it.temp && it.temp !== 'None' ? `(${it.temp})` : ''}</div>
                    ))}
                    {Number(order.discount_amount || 0) > 0 && (
                      <div style={{ color: '#16a34a', fontWeight: 700 }}>🎟️ Voucher {order.voucher_code}: -{formatRp(order.discount_amount)}</div>
                    )}
                    {cleanNotes && <div style={{ color: '#b45309', marginTop: 4 }}>Catatan: {cleanNotes}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {order.status === 'pending' && order.payment_method === 'qris' && (
                      <button
                        className="btn btn-green"
                        style={{ fontSize: 12, padding: '7px 12px' }}
                        disabled={busySsId === order.id}
                        onClick={() => handleAcceptSelfService(order, true)}
                      >
                        ✓ Lunas QRIS & Proses
                      </button>
                    )}
                    {order.status === 'pending' && (
                      <button
                        className="btn btn-primary"
                        style={{ fontSize: 12, padding: '7px 12px' }}
                        disabled={busySsId === order.id}
                        onClick={() => handleAcceptSelfService(order, false)}
                      >
                        {order.payment_method === 'qris' ? 'Terima (Belum Bayar)' : '✓ Terima ke POS'}
                      </button>
                    )}
                    {order.status === 'preparing' && (
                      <button
                        className="btn btn-primary"
                        style={{ fontSize: 12, padding: '7px 12px' }}
                        disabled={busySsId === order.id}
                        onClick={() => handleUpdateSelfService(order.id, isDelivery ? 'delivering' : 'ready')}
                      >
                        {isDelivery ? '🛵 Kirim / Sedang Diantar' : '✨ Siap Diambil'}
                      </button>
                    )}
                    {(order.status === 'ready' || order.status === 'delivering') && (
                      <button
                        className="btn btn-outline"
                        style={{ fontSize: 12, padding: '7px 12px' }}
                        disabled={busySsId === order.id}
                        onClick={() => handleUpdateSelfService(order.id, 'completed')}
                      >
                        ✓ Selesai
                      </button>
                    )}
                    <button
                      className="btn btn-outline"
                      style={{ fontSize: 12, padding: '7px 12px', color: '#ef4444' }}
                      disabled={busySsId === order.id}
                      onClick={() => handleUpdateSelfService(order.id, 'canceled')}
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="queue-grid">
        <div className="queue-section" id="section-barista">
          <h3 className="section-title"><Coffee size={18} /> Sedang Dibuat (Barista)</h3>
          <div className="order-list">
            {processing.length === 0 ? (
              <div className="empty-state">Tidak ada pesanan yang diproses</div>
            ) : (
              processing.map(order => (
                <OrderCard key={order.id} order={order} onUpdate={updateStatus} onEdit={editOrder} onPrint={printReceipt} />
              ))
            )}
          </div>
        </div>

        <div className="queue-section" id="section-cashier">
          <h3 className="section-title"><CreditCard size={18} /> Menunggu Pembayaran (Kasir)</h3>
          <div className="order-list">
            {waiting.length === 0 ? (
              <div className="empty-state">Tidak ada pesanan menunggu bayar</div>
            ) : (
              waiting.map(order => (
                <OrderCard key={order.id} order={order} onUpdate={updateStatus} onEdit={editOrder} onPrint={printReceipt} />
              ))
            )}
          </div>
        </div>
      </div>

      {showPayment && (
        <PaymentModal
          method={showPayment}
          total={getTotal()}
          customerName={customerName}
          onClose={() => {
            setShowPayment(false)
            loadOrders() // Refresh queue after payment
          }}
        />
      )}
    </div>
  )
}

function OrderCard({ order, onUpdate, onEdit, onPrint }) {
  const isWaiting = order.status === 'waiting_payment'

  return (
    <div className={`order-card ${isWaiting ? 'waiting' : 'processing'}`}>
      <div className="order-card-header">
        <div className="order-receipt-no">#{(order.receiptNo || '').split('-')[1] || order.receiptNo || order.id}</div>
        <div className="order-time">{formatDateTime(order.createdAt).split(' ')[3] || ''}</div>
      </div>

      <div className="order-customer">
        <div className="flex items-center gap-2">
          <User size={13} strokeWidth={2.5} />
          <strong>{order.customerName || 'Tamu'}</strong>
        </div>
        <span className="payment-tag">{PAYMENT_LABELS[order.paymentMethod]}</span>
      </div>

      <div className="order-items">
        {order.items.map((item, i) => (
          <div key={i} className="order-item-container" style={{ marginBottom: '8px' }}>
            <div className="order-item-row">
              <span className="item-qty">{item.qty}x</span>
              <span className="item-name">{item.name} {item.temp !== 'None' ? `(${item.temp})` : ''}</span>
            </div>
            {item.variants && item.variants.length > 0 && (
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '24px', marginTop: '2px' }}>
                {item.variants.join(', ')}
              </div>
            )}
            {item.selectedAddons && item.selectedAddons.length > 0 && (
              <div style={{ fontSize: '11px', color: 'var(--amber)', marginLeft: '24px', marginTop: '2px' }}>
                {item.selectedAddons.map(a => `+${a.qty || 1} ${a.name}`).join(', ')}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="order-footer">
        <div className="flex gap-2">
          <button className="btn-icon-sq" onClick={() => onEdit(order)} title="Edit Pesanan">
            <Edit2 size={13} />
          </button>
          <button className="btn-icon-sq" onClick={() => onPrint(order)} title="Print Struk">
            <Printer size={13} />
          </button>
          <button className="btn-icon-sq danger" onClick={() => onUpdate(order.id, 'canceled')} title="Batalkan Pesanan">
            <XCircle size={13} />
          </button>
        </div>
        <div className="order-actions">
          {isWaiting ? (
            <div className="flex gap-2">
              <button className="btn btn-green btn-sm" onClick={() => onEdit(order, true)}>
                <Banknote size={14} /> Payment
              </button>
              {/* <button className="btn btn-green btn-sm" onClick={() => onUpdate(order.id, 'delivered')}>
                <CheckCircle2 size={14} /> Selesai
              </button> */}
            </div>
          ) : (
            <button className="btn btn-blue btn-sm" onClick={() => onUpdate(order.id, 'waiting_payment')}>
              <CheckCircle2 size={14} /> Selesai Dibuat
            </button>
          )}
        </div>
      </div>
    </div>
  )
}


