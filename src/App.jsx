import { useState, useEffect } from 'react'
import { 
  Coffee, BarChart2, Settings, ShoppingBag, 
  Menu, X, Clock, Package, Tag,
  ChevronsLeft, ChevronsRight, PlusCircle, Lock,
  ArrowRight, ChevronLeft, ShoppingCart, Utensils, Bell, Share2
} from 'lucide-react'
import POSView from './components/POS/POSView'
import Cart from './components/Cart/Cart'
import Products from './components/Products/Products'
import Categories from './components/Categories/Categories'
import AuthPage from './components/Auth/AuthPage'
import PinLogin from './components/Auth/PinLogin'
import OwnerSetup from './components/Auth/OwnerSetup'
import AddOns from './components/AddOns/AddOns'
import Inventory from './components/Inventory/Inventory'
import QueuePage from './components/Queue/QueuePage'
import Reports from './components/Reports/Reports'
import SettingsPage from './components/Settings/Settings'
import SelfServiceOrderPage from './components/SelfService/SelfServiceOrderPage'
import BaristaGamePage from './components/Game/BaristaGamePage'
import { Toast, toast } from './components/ui'
import { db, getAllSettings } from './db'
import { useCartStore } from './store/cartStore'
import { runDailyAutoBackup } from './utils/autoBackup'
import { supabase } from './lib/supabase'
import {
  fetchActiveSelfServiceOrders,
  getLicenseFeatureFlags,
  getStoreCode,
  playOrderChime,
  requestOrderNotificationPermission,
  showOrderNotification,
  startOrderAlarm,
  stopOrderAlarm,
  subscribeSelfServiceOrders,
  unlockOrderAudio,
} from './utils/selfService'
import { subscribeDeviceToPush } from './utils/webPush'
import './App.css'

const NAV_ITEMS = [
  { id: 'pos',        label: 'Kasir',      Icon: ShoppingCart },
  { id: 'queue',      label: 'Antrean',    Icon: Clock },
  { id: 'products',   label: 'Produk',     Icon: Package },
  { id: 'categories', label: 'Kategori',   Icon: Tag },
  { id: 'addons',     label: 'Add-On',     Icon: PlusCircle },
  { id: 'inventory',  label: 'Bahan',      Icon: Coffee },
  { id: 'reports',    label: 'Laporan',    Icon: BarChart2 },
  { id: 'settings',   label: 'Pengaturan', Icon: Settings },
]

export default function App() {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/order') return <SelfServiceOrderPage />
  if (pathname === '/game') return <BaristaGamePage />
  return <POSApp />
}

function POSApp() {
  const [page, setPage] = useState('pos')
  const [shopName, setShopName] = useState('Bestari POS')
  const [shopLogo, setShopLogo] = useState(null)
  const [isAuthenticated, setIsAuthenticated] = useState(() => !!localStorage.getItem('bestari_license'))
  const [now, setNow] = useState(new Date())
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  
  const [isReady, setIsReady] = useState(false)
  const [needsOwnerSetup, setNeedsOwnerSetup] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [pendingSsCount, setPendingSsCount] = useState(0)
  const [alarmMuted, setAlarmMuted] = useState(false)
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  )

  // Continuous GoFood-style merchant alarm while there are unconfirmed pending QR orders
  useEffect(() => {
    if (pendingSsCount > 0 && !alarmMuted) {
      startOrderAlarm()
    } else {
      stopOrderAlarm()
    }
    return () => stopOrderAlarm()
  }, [pendingSsCount, alarmMuted])

  const { items, getTotal } = useCartStore()
  const itemCount = items.reduce((s, i) => s + i.qty, 0)
  const total = getTotal()

  useEffect(() => {
    if (!isAuthenticated) return

    // Background validation (won't block offline usage if internet is down)
    const validateLicense = async () => {
      try {
        const storedStr = localStorage.getItem('bestari_license')
        if (!storedStr) return
        const stored = JSON.parse(storedStr)
        if (!stored.key || !stored.deviceId) return

        const { data, error } = await supabase
          .from('licenses')
          .select('device_id, is_active')
          .eq('license_key', stored.key)
          .maybeSingle()

        if (!error && (!data || !data.is_active || data.device_id !== stored.deviceId)) {
          // If license was renamed/removed, deactivated, or device ID no longer matches (reset by admin)
          localStorage.removeItem('bestari_license')
          setIsAuthenticated(false)
          alert('Sesi lisensi telah berakhir, diubah, atau di-reset. Silakan lakukan aktivasi ulang.')
        }
      } catch (err) {
        // Ignore network errors, remain offline capable
      }
    }
    validateLicense()

    getAllSettings().then(s => {
      if (s.shopName) setShopName(s.shopName)
      if (s.shopLogo) setShopLogo(s.shopLogo)
      if (!s.ownerPin) {
        setNeedsOwnerSetup(true)
      }
      setIsReady(true)
    })

    db.addons.count().then(count => {
      if (count === 0) {
        db.addons.bulkAdd([
          { name: 'Extra Espresso', price: 5000, isActive: 1 },
          { name: 'Extra Susu', price: 3000, isActive: 1 },
          { name: 'Vanilla Syrup', price: 4000, isActive: 1 },
          { name: 'Caramel Syrup', price: 4000, isActive: 1 },
        ])
      }
    })

    const tick = setInterval(() => setNow(new Date()), 1000)

    // Unlock Web Audio on first user interaction anywhere in POS
    const handleUnlock = () => unlockOrderAudio()
    window.addEventListener('pointerdown', handleUnlock, { passive: true })
    window.addEventListener('keydown', handleUnlock, { passive: true })

    // Global real-time + 10s polling fallback for Self-Service QR Orders
    const storeCode = getStoreCode()
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      subscribeDeviceToPush(storeCode)
    }
    const seenIds = new Set()
    let initialized = false

    const notifyNewOrder = (order) => {
      if (!order?.id || seenIds.has(order.id)) return
      seenIds.add(order.id)
      setAlarmMuted(false)
      playOrderChime(true)
      toast.info(
        `🔔 Pesanan QR Meja ${order.table_no || ''} (${order.order_code || ''}) masuk!`
      )
      if (document.visibilityState !== 'visible') {
        showOrderNotification(order, () => setPage('queue'))
      }
    }

    const refreshPendingCount = async () => {
      const active = await fetchActiveSelfServiceOrders(storeCode)
      const pending = active.filter(o => o.status === 'pending')
      if (!initialized) {
        active.forEach(o => seenIds.add(o.id))
        initialized = true
      } else {
        pending.forEach(o => {
          if (!seenIds.has(o.id)) notifyNewOrder(o)
        })
      }
      setPendingSsCount(pending.length)
    }
    refreshPendingCount()

    const pollTimer = setInterval(refreshPendingCount, 8000)

    const unsubSs = subscribeSelfServiceOrders(storeCode, (payload) => {
      if (payload.eventType === 'INSERT' && payload.new) {
        notifyNewOrder(payload.new)
      }
      refreshPendingCount()
    })

    return () => {
      clearInterval(tick)
      clearInterval(pollTimer)
      window.removeEventListener('pointerdown', handleUnlock)
      window.removeEventListener('keydown', handleUnlock)
      unsubSs()
    }
  }, [isAuthenticated])

  if (!isAuthenticated) return <AuthPage onLoginSuccess={() => setIsAuthenticated(true)} />
  if (!isReady) return <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">Loading...</div>
  if (needsOwnerSetup) return (
    <OwnerSetup onComplete={() => {
      setNeedsOwnerSetup(false)
      setCurrentUser({ role: 'OWNER', name: 'Owner' })
    }} />
  )
  if (!currentUser) return <PinLogin onLogin={(user) => setCurrentUser(user)} />

  const handleNavigate = (id) => {
    if (currentUser.role === 'CASHIER' && (id === 'settings' || id === 'reports' || id === 'inventory')) {
      alert('Akses Ditolak. Menu ini hanya untuk Owner.')
      return
    }
    setPage(id)
    if (window.innerWidth <= 768) setSidebarOpen(false)
  }

  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  const dateStr = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })
  const featureFlags = getLicenseFeatureFlags()

  async function handleShareOrderLink() {
    const storeCode = getStoreCode()
    const orderUrl = `${window.location.origin}/order?store=${encodeURIComponent(storeCode)}&mode=delivery`
    const shareTitle = `Order Online • ${shopName}`
    const shareText = `Pesan menu favorit di ${shopName} langsung dari sini:`

    try {
      if (navigator.share) {
        await navigator.share({ title: shareTitle, text: shareText, url: orderUrl })
        return
      }
    } catch (err) {
      if (err?.name === 'AbortError') return
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(orderUrl)
      } else {
        const ta = document.createElement('textarea')
        ta.value = orderUrl
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      toast.success('Link Order berhasil disalin! Siap dibagikan 🔗')
    } catch {
      toast.error('Gagal menyalin link order')
    }
  }

  return (
    <div className="app">
      <Toast />
      {sidebarOpen && <div className="sidebar-overlay visible" onClick={() => setSidebarOpen(false)} />}

      <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} ${sidebarOpen ? 'mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <img src={shopLogo || '/bestari-logo.svg'} alt="Logo" className="brand-logo" />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span className="brand-name" style={{ fontSize: 16 }}>{shopName}</span>
            <span style={{ fontSize: 11, color: 'var(--tosca)', marginTop: 2, display: 'flex', alignItems: 'center', gap: 4 }}>
              <div style={{width: 6, height: 6, borderRadius: 3, background: 'var(--tosca)'}} />
              {currentUser?.name || 'Kasir'}
            </span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isRestricted = currentUser?.role === 'CASHIER' && (id === 'settings' || id === 'reports' || id === 'inventory')
            if (isRestricted) return null
            return (
              <button
                key={id}
                className={`nav-btn ${page === id ? 'active' : ''}`}
                onClick={() => handleNavigate(id)}
                title={label}
              >
                <span className="nav-icon" style={{ position: 'relative' }}>
                  <Icon size={18} strokeWidth={2} />
                  {id === 'queue' && pendingSsCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: -6,
                        right: -8,
                        minWidth: 17,
                        height: 17,
                        borderRadius: 999,
                        background: '#ef4444',
                        color: '#fff',
                        fontSize: 10,
                        fontWeight: 800,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '0 4px',
                      }}
                    >
                      {pendingSsCount}
                    </span>
                  )}
                </span>
                <span className="nav-label">{label}</span>
              </button>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          {featureFlags.enableSelfService && (
            <button
              type="button"
              onClick={() => {
                handleShareOrderLink()
                setSidebarOpen(false)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                width: '100%',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid #10b981',
                background: 'rgba(16, 185, 129, 0.12)',
                color: '#059669',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                marginBottom: 8,
              }}
              title="Bagikan Link Order Online"
            >
              <Share2 size={14} />
              {!sidebarCollapsed && <span>Share Link Order</span>}
            </button>
          )}
          {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
            <button
              type="button"
              onClick={async () => {
                const res = await requestOrderNotificationPermission()
                setNotifPerm(res)
                playOrderChime()
                if (res === 'granted') {
                  const subRes = await subscribeDeviceToPush(getStoreCode())
                  if (subRes.ok) {
                    toast.success('Push Notif Lock Screen & Bel aktif! 🔔')
                  } else {
                    toast.info(`Bel aktif! (Push background: ${subRes.reason})`)
                  }
                } else {
                  toast.info('Suara bel aktif! Izinkan notifikasi browser agar muncul saat tab ditutup.')
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                width: '100%',
                padding: '8px 10px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--tosca)',
                background: 'rgba(0, 151, 178, 0.12)',
                color: 'var(--tosca)',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                marginBottom: 8,
              }}
              title="Aktifkan Notifikasi & Bel Pesanan"
            >
              <Bell size={14} />
              {!sidebarCollapsed && <span>Aktifkan Bel Notif</span>}
            </button>
          )}
          <div className="sidebar-time">
            <span className="time-clock">{timeStr}</span>
            <span className="time-date">{dateStr}</span>
          </div>
          {/* Collapse toggle hanya desktop */}
          <button
            className="sidebar-toggle-btn"
            onClick={() => setSidebarCollapsed(c => !c)}
            title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
          >
            {sidebarCollapsed
              ? <ChevronsRight size={16} strokeWidth={2.5} />
              : <ChevronsLeft size={16} strokeWidth={2.5} />
            }
          </button>
          {/* Logout/Lock button */}
          <button
            className="sidebar-logout-btn"
            style={{ 
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: '100%', padding: '8px', borderRadius: 'var(--radius-md)', 
              border: 'none', cursor: 'pointer', background: 'var(--bg-card)', 
              marginTop: '4px' 
            }}
            onClick={() => {
              if (confirm('Kunci layar dan keluar dari sesi ini?')) {
                setCurrentUser(null)
              }
            }}
            title="Kunci Layar"
          >
            <Lock size={16} strokeWidth={2.5} color="var(--red)" />
          </button>
        </div>
      </aside>

      {/* ===================== MAIN BODY ===================== */}
      <div className="app-body">
        {/* Mobile Topbar (hanya tampil di ≤768px) */}
        <header className="topbar">
          <button className="hamburger-btn" onClick={() => setSidebarOpen(o => !o)}>
            {sidebarOpen ? <X size={20} strokeWidth={2.5} /> : <Menu size={20} strokeWidth={2.5} />}
          </button>
          <div className="topbar-brand">
            <img src={shopLogo || '/bestari-logo.svg'} alt="Logo" className="brand-logo" />
            <span className="brand-name">{shopName}</span>
          </div>
          <div className="topbar-right" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {featureFlags.enableSelfService && (
              <button
                type="button"
                onClick={handleShareOrderLink}
                style={{
                  border: '1px solid rgba(255,255,255,0.4)',
                  background: 'rgba(255,255,255,0.16)',
                  color: '#ffffff',
                  borderRadius: 8,
                  padding: '5px 8px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
                title="Bagikan Link Order"
              >
                <Share2 size={14} />
              </button>
            )}
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={async () => {
                  const res = await requestOrderNotificationPermission()
                  setNotifPerm(res)
                  playOrderChime()
                  if (res === 'granted') {
                    const subRes = await subscribeDeviceToPush(getStoreCode())
                    if (subRes.ok) {
                      toast.success('Push Notif Lock Screen & Bel aktif! 🔔')
                    } else {
                      toast.info(`Bel aktif! (Push background: ${subRes.reason})`)
                    }
                  } else {
                    toast.info('Suara bel aktif! Izinkan notifikasi di pengaturan browser.')
                  }
                }}
                style={{
                  border: '1px solid rgba(255,255,255,0.4)',
                  background: 'rgba(255,255,255,0.16)',
                  color: '#fff',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                <Bell size={13} /> Bel
              </button>
            )}
            {pendingSsCount > 0 && (
              <button
                type="button"
                onClick={() => setPage('queue')}
                style={{
                  border: 'none',
                  background: '#ef4444',
                  color: '#fff',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: 11,
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  cursor: 'pointer',
                }}
              >
                🔔 {pendingSsCount}
              </button>
            )}
            <div className="topbar-time">
              <div className="time-clock-row">
                <Clock size={11} color="rgba(255,255,255,0.7)" strokeWidth={2} />
                <span className="time-clock" style={{ fontSize:14 }}>{timeStr}</span>
              </div>
            </div>
          </div>
        </header>

        {/* Global Mobile & Desktop Alert Banner for Incoming QR Self-Service Orders */}
        {pendingSsCount > 0 && (
          <div
            style={{
              background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
              color: '#fff',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              fontSize: 13,
              fontWeight: 800,
              boxShadow: '0 4px 14px rgba(239,68,68,0.35)',
            }}
          >
            <span
              onClick={() => setPage('queue')}
              style={{ cursor: 'pointer', flex: 1 }}
            >
              🔔 {pendingSsCount} Pesanan QR Meja menunggu konfirmasi!
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => setAlarmMuted(m => !m)}
                style={{
                  border: '1px solid rgba(255,255,255,0.45)',
                  background: 'rgba(0,0,0,0.18)',
                  color: '#fff',
                  padding: '4px 9px',
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {alarmMuted ? '🔊 Bunyikan' : '🔇 Diam'}
              </button>
              {page !== 'queue' && (
                <button
                  type="button"
                  onClick={() => setPage('queue')}
                  style={{
                    border: 'none',
                    background: 'rgba(255,255,255,0.24)',
                    color: '#fff',
                    padding: '4px 10px',
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Antrean →
                </button>
              )}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="main-content">
          {(() => {
            if (page === 'pos') {
              return (
                <div className={`pos-layout ${mobileCartOpen ? 'cart-open' : ''}`}>
                  <div className="pos-left">
                    <POSView />
                    {!mobileCartOpen && itemCount > 0 && (
                      <div className="mobile-cart-fab-wrap">
                        <button className="mobile-cart-fab" onClick={() => setMobileCartOpen(true)}>
                          <div className="fab-left">
                            <div className="fab-badge">{itemCount}</div>
                            <span>Lihat Pesanan</span>
                          </div>
                          <div className="fab-right">
                            <span>Rp {total.toLocaleString('id-ID')}</span>
                            <ArrowRight size={18} />
                          </div>
                        </button>
                      </div>
                    )}
                  </div>
                  <div className={`pos-right ${mobileCartOpen ? 'open' : ''}`}>
                    {mobileCartOpen && (
                      <button className="mobile-cart-close" onClick={() => setMobileCartOpen(false)}>
                        <ChevronLeft size={20} /> Kembali ke Menu
                      </button>
                    )}
                    <Cart />
                  </div>
                </div>
              )
            }
            if (page === 'products')   return <Products role={currentUser?.role} />
            if (page === 'categories') return <Categories role={currentUser?.role} />
            if (page === 'addons')     return <AddOns role={currentUser?.role} />
            if (page === 'queue')      return <QueuePage onNavigate={setPage} />
            if (page === 'inventory')  return <Inventory />
            if (page === 'reports')    return <Reports />
            return <SettingsPage onLogoChange={setShopLogo} />
          })()}
        </main>
      </div>
    </div>
  )
}
