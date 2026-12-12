import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  QrCode,
  RefreshCw,
  ExternalLink,
  Gamepad2,
  Download,
  MapPin,
  Truck,
  Lock,
  Copy,
  CheckCircle2,
  Store,
  Zap,
  Megaphone,
  Clock,
  Tag,
  Plus,
  Trash2,
} from 'lucide-react'
import { db, getAllSettings, setSetting } from '../../db'
import {
  DEFAULT_GAME_VOUCHER_MIN_SPEND,
  DEFAULT_GAME_VOUCHER_TIERS,
  deleteStoreVoucher,
  fetchStoreVouchers,
  getLicenseFeatureFlags,
  getStoreCode,
  parseFlashSaleItems,
  parseGameVoucherTiers,
  syncMenuToCloud,
  upsertStoreVoucher,
} from '../../utils/selfService'
import { formatRp } from '../../utils/format'
import { toast } from '../ui'

export default function SelfServiceSettingsCard() {
  const flags = getLicenseFeatureFlags()
  const [syncing, setSyncing] = useState(false)
  const [activeSubTab, setActiveSubTab] = useState('delivery') // 'delivery' | 'voucher' | 'banner' | 'flashsale'
  const [gpsLoading, setGpsLoading] = useState(false)
  const [tableInput, setTableInput] = useState('01')
  const [qrDataUrl, setQrDataUrl] = useState('')

  // Delivery & Game Config (persisted in Dexie settings + synced to Supabase public_menus)
  const [deliveryEnabled, setDeliveryEnabled] = useState(true)
  const [gameEnabled, setGameEnabled] = useState(true)
  const [shopLat, setShopLat] = useState('')
  const [shopLng, setShopLng] = useState('')
  const [freeRadiusKm, setFreeRadiusKm] = useState('3')
  const [deliveryFee, setDeliveryFee] = useState('8000')
  const [maxDeliveryKm, setMaxDeliveryKm] = useState('10')
  const [voucherTiers, setVoucherTiers] = useState(DEFAULT_GAME_VOUCHER_TIERS)
  const [voucherMinSpend, setVoucherMinSpend] = useState(String(DEFAULT_GAME_VOUCHER_MIN_SPEND))

  // Store Open / Close & Operating Hours
  const [storeIsOpen, setStoreIsOpen] = useState(true)
  const [storeHoursEnabled, setStoreHoursEnabled] = useState(false)
  const [storeOpenTime, setStoreOpenTime] = useState('08:00')
  const [storeCloseTime, setStoreCloseTime] = useState('22:00')
  const [storeClosedMessage, setStoreClosedMessage] = useState('')

  // Promo Banner
  const [promoBannerEnabled, setPromoBannerEnabled] = useState(false)
  const [promoBannerTitle, setPromoBannerTitle] = useState('')
  const [promoBannerSubtitle, setPromoBannerSubtitle] = useState('')
  const [promoBannerVoucherCode, setPromoBannerVoucherCode] = useState('')

  // Scheduled Flash Sale
  const [flashSaleEnabled, setFlashSaleEnabled] = useState(false)
  const [flashSaleTitle, setFlashSaleTitle] = useState('Flash Sale Ngopi Siang')
  const [flashSaleStart, setFlashSaleStart] = useState('13:30')
  const [flashSaleEnd, setFlashSaleEnd] = useState('16:00')
  const [flashSaleDays, setFlashSaleDays] = useState('all')
  const [flashSaleItems, setFlashSaleItems] = useState([]) // [{ productId, promoPrice }]
  const [allProducts, setAllProducts] = useState([])

  // Voucher Management (Supabase `vouchers` table)
  const [storeVouchers, setStoreVouchers] = useState([])
  const [voucherLoading, setVoucherLoading] = useState(false)
  const [voucherFormCode, setVoucherFormCode] = useState('')
  const [voucherFormType, setVoucherFormType] = useState('fixed')
  const [voucherFormValue, setVoucherFormValue] = useState('3000')
  const [voucherFormMinSpend, setVoucherFormMinSpend] = useState('15000')
  const [savingVoucher, setSavingVoucher] = useState(false)

  const [copiedBio, setCopiedBio] = useState(false)

  const storeCode = getStoreCode()
  const baseUrl = window.location.origin
  const orderUrl = `${baseUrl}/order?meja=${encodeURIComponent(
    tableInput || '01'
  )}&store=${encodeURIComponent(storeCode)}`
  const bioDeliveryUrl = `${baseUrl}/order?store=${encodeURIComponent(storeCode)}&mode=delivery`
  const gameUrl = `${baseUrl}/game`

  async function copyBioLink() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(bioDeliveryUrl)
      } else {
        const ta = document.createElement('textarea')
        ta.value = bioDeliveryUrl
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiedBio(true)
      toast.success('Link Bio IG Delivery berhasil disalin')
      setTimeout(() => setCopiedBio(false), 2000)
    } catch {
      toast.error('Gagal menyalin link, silakan salin manual dari kotak link')
    }
  }

  useEffect(() => {
    getAllSettings().then((s) => {
      if (s.deliveryEnabled !== undefined) setDeliveryEnabled(s.deliveryEnabled !== 'false')
      if (s.gameEnabled !== undefined) setGameEnabled(s.gameEnabled !== 'false')
      if (s.shopLat) setShopLat(String(s.shopLat))
      if (s.shopLng) setShopLng(String(s.shopLng))
      if (s.freeDeliveryRadiusKm !== undefined) setFreeRadiusKm(String(s.freeDeliveryRadiusKm))
      if (s.deliveryFee !== undefined) setDeliveryFee(String(s.deliveryFee))
      if (s.maxDeliveryKm !== undefined) setMaxDeliveryKm(String(s.maxDeliveryKm))
      if (s.gameVoucherTiers) setVoucherTiers(parseGameVoucherTiers(s.gameVoucherTiers))
      if (s.gameVoucherMinSpend !== undefined) setVoucherMinSpend(String(s.gameVoucherMinSpend))
      // Store Open/Close
      if (s.storeIsOpen !== undefined) setStoreIsOpen(s.storeIsOpen !== 'false')
      if (s.storeHoursEnabled !== undefined) setStoreHoursEnabled(s.storeHoursEnabled === 'true')
      if (s.storeOpenTime) setStoreOpenTime(String(s.storeOpenTime))
      if (s.storeCloseTime) setStoreCloseTime(String(s.storeCloseTime))
      if (s.storeClosedMessage !== undefined) setStoreClosedMessage(String(s.storeClosedMessage))
      // Promo Banner
      if (s.promoBannerEnabled !== undefined) setPromoBannerEnabled(s.promoBannerEnabled === 'true')
      if (s.promoBannerTitle !== undefined) setPromoBannerTitle(String(s.promoBannerTitle))
      if (s.promoBannerSubtitle !== undefined) setPromoBannerSubtitle(String(s.promoBannerSubtitle))
      if (s.promoBannerVoucherCode !== undefined) setPromoBannerVoucherCode(String(s.promoBannerVoucherCode))
      // Flash Sale
      if (s.flashSaleEnabled !== undefined) setFlashSaleEnabled(s.flashSaleEnabled === 'true')
      if (s.flashSaleTitle) setFlashSaleTitle(String(s.flashSaleTitle))
      if (s.flashSaleStart) setFlashSaleStart(String(s.flashSaleStart))
      if (s.flashSaleEnd) setFlashSaleEnd(String(s.flashSaleEnd))
      if (s.flashSaleDays) setFlashSaleDays(String(s.flashSaleDays))
      if (s.flashSaleItems) setFlashSaleItems(parseFlashSaleItems(s.flashSaleItems))
    })
    db.products.toArray().then((prods) => {
      setAllProducts(prods.filter((p) => p.isActive !== 0))
    })
    loadVouchers()
  }, [])

  async function loadVouchers() {
    setVoucherLoading(true)
    try {
      const list = await fetchStoreVouchers(storeCode)
      setStoreVouchers(list)
    } finally {
      setVoucherLoading(false)
    }
  }

  async function handleSaveVoucher(e) {
    e.preventDefault()
    if (savingVoucher) return
    setSavingVoucher(true)
    try {
      await upsertStoreVoucher({
        storeCode,
        code: voucherFormCode,
        discountType: voucherFormType,
        discountValue: Number(voucherFormValue || 0),
        minSpend: Number(voucherFormMinSpend || 0),
        isActive: true,
      })
      toast.success(`Voucher ${voucherFormCode.trim().toUpperCase()} berhasil disimpan!`)
      setVoucherFormCode('')
      await loadVouchers()
    } catch (err) {
      toast.error(`Gagal menyimpan voucher: ${err.message}`)
    } finally {
      setSavingVoucher(false)
    }
  }

  async function handleToggleVoucherActive(v) {
    try {
      await upsertStoreVoucher({
        storeCode,
        code: v.code,
        discountType: v.discount_type,
        discountValue: v.discount_value,
        minSpend: v.min_spend,
        isActive: !v.is_active,
      })
      await loadVouchers()
    } catch (err) {
      toast.error(`Gagal mengubah status voucher: ${err.message}`)
    }
  }

  async function handleDeleteVoucher(v) {
    if (!window.confirm(`Hapus voucher ${v.code}?`)) return
    try {
      await deleteStoreVoucher(v.id)
      if (promoBannerVoucherCode === v.code) setPromoBannerVoucherCode('')
      toast.success(`Voucher ${v.code} dihapus`)
      await loadVouchers()
    } catch (err) {
      toast.error(`Gagal menghapus voucher: ${err.message}`)
    }
  }

  useEffect(() => {
    QRCode.toDataURL(orderUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#083344', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {})
  }, [orderUrl])

  function handleCaptureShopGps() {
    if (!navigator.geolocation) {
      toast.error('Browser tidak mendukung GPS')
      return
    }
    setGpsLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setShopLat(pos.coords.latitude.toFixed(6))
        setShopLng(pos.coords.longitude.toFixed(6))
        setGpsLoading(false)
        toast.success('Koordinat GPS toko berhasil diambil! Klik Simpan & Sinkronkan.')
      },
      () => {
        setGpsLoading(false)
        toast.error('Gagal mengambil GPS toko. Pastikan izin lokasi aktif.')
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  async function handleSaveAndSync() {
    setSyncing(true)
    try {
      await Promise.all([
        setSetting('deliveryEnabled', String(deliveryEnabled)),
        setSetting('gameEnabled', String(gameEnabled)),
        setSetting('shopLat', shopLat),
        setSetting('shopLng', shopLng),
        setSetting('freeDeliveryRadiusKm', Number(freeRadiusKm || 3)),
        setSetting('deliveryFee', Number(deliveryFee || 0)),
        setSetting('maxDeliveryKm', Number(maxDeliveryKm || 10)),
        setSetting('gameVoucherTiers', JSON.stringify(parseGameVoucherTiers(voucherTiers))),
        setSetting('gameVoucherMinSpend', Number(voucherMinSpend || 0)),
        // Store Open/Close
        setSetting('storeIsOpen', String(storeIsOpen)),
        setSetting('storeHoursEnabled', String(storeHoursEnabled)),
        setSetting('storeOpenTime', storeOpenTime || '08:00'),
        setSetting('storeCloseTime', storeCloseTime || '22:00'),
        setSetting('storeClosedMessage', storeClosedMessage.trim()),
        // Promo Banner
        setSetting('promoBannerEnabled', String(promoBannerEnabled)),
        setSetting('promoBannerTitle', promoBannerTitle.trim()),
        setSetting('promoBannerSubtitle', promoBannerSubtitle.trim()),
        setSetting('promoBannerVoucherCode', promoBannerVoucherCode.trim().toUpperCase()),
        // Flash Sale
        setSetting('flashSaleEnabled', String(flashSaleEnabled)),
        setSetting('flashSaleTitle', flashSaleTitle.trim() || 'Flash Sale Ngopi Siang'),
        setSetting('flashSaleStart', flashSaleStart || '13:30'),
        setSetting('flashSaleEnd', flashSaleEnd || '16:00'),
        setSetting('flashSaleDays', flashSaleDays || 'all'),
        setSetting('flashSaleItems', JSON.stringify(parseFlashSaleItems(flashSaleItems))),
      ])
      const res = await syncMenuToCloud()
      toast.success(`Berhasil simpan config & sinkronkan ${res.count} menu ke Cloud! ☁️`)
    } catch (err) {
      toast.error(
        `Gagal sinkronisasi: ${err.message}. Pastikan SQL supabase/self_service_schema.sql sudah dijalankan.`
      )
    } finally {
      setSyncing(false)
    }
  }

  function handleDownloadQr() {
    if (!qrDataUrl) return
    const a = document.createElement('a')
    a.href = qrDataUrl
    a.download = `QR-Meja-${tableInput || '01'}-NAQANO.png`
    a.click()
  }

  if (!flags.enableSelfService) {
    return (
      <div className="settings-section" style={{ border: '1.5px dashed #f59e0b', background: '#fffbeb' }}>
        <div className="settings-section-title" style={{ color: '#b45309' }}>
          <Lock size={16} /> Fitur Khusus Paket PRO (Lisensi Saat Ini: {flags.tier})
        </div>
        <p style={{ fontSize: 13, color: '#78350f', lineHeight: 1.55 }}>
          Upgrade lisensi BestariPOS ke paket <strong>PRO</strong> untuk mengaktifkan
          QR Self-Service Meja, Pesan Antar Delivery (0% Komisi), dan Mini Game Loyalty.
        </p>
      </div>
    )
  }

  function toggleFlashSaleProduct(prod) {
    setFlashSaleItems((prev) => {
      const exists = prev.some((it) => Number(it.productId) === Number(prod.id))
      if (exists) {
        return prev.filter((it) => Number(it.productId) !== Number(prod.id))
      }
      const suggested = Math.max(0, Math.round((Number(prod.priceDirect || 0) * 0.8) / 500) * 500)
      return [...prev, { productId: Number(prod.id), promoPrice: suggested }]
    })
  }

  function updateFlashSalePrice(productId, value) {
    const price = Math.max(0, Number(value || 0))
    setFlashSaleItems((prev) =>
      prev.map((it) => (Number(it.productId) === Number(productId) ? { ...it, promoPrice: price } : it))
    )
  }

  const storeMode = !storeIsOpen ? 'closed' : storeHoursEnabled ? 'auto' : 'open'

  function handleSelectStoreMode(mode) {
    if (mode === 'open') {
      setStoreIsOpen(true)
      setStoreHoursEnabled(false)
      setSetting('storeIsOpen', 'true')
      setSetting('storeHoursEnabled', 'false')
    } else if (mode === 'auto') {
      setStoreIsOpen(true)
      setStoreHoursEnabled(true)
      setSetting('storeIsOpen', 'true')
      setSetting('storeHoursEnabled', 'true')
    } else {
      setStoreIsOpen(false)
      setStoreHoursEnabled(false)
      setSetting('storeIsOpen', 'false')
      setSetting('storeHoursEnabled', 'false')
    }
  }

  return (
    <div className="omni-settings-stack">
      {/* Compact Store Status Bar (Dropdown) */}
      <div className="settings-section omni-card" style={{ gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              className="omni-icon-badge"
              style={{
                background:
                  storeMode === 'closed'
                    ? 'rgba(239, 68, 68, 0.14)'
                    : storeMode === 'auto'
                    ? 'rgba(0, 151, 178, 0.14)'
                    : 'rgba(16, 185, 129, 0.14)',
                color:
                  storeMode === 'closed'
                    ? '#dc2626'
                    : storeMode === 'auto'
                    ? '#0097b2'
                    : '#059669',
              }}
            >
              <Store size={18} />
            </div>
            <div>
              <div className="omni-card-title">Status Toko Online</div>
              <div className="omni-card-sub">Atur buka, tutup sementara, atau jam operasional</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: '1 1 280px', justifyContent: 'flex-end' }}>
            <select
              className="input"
              value={storeMode}
              onChange={(e) => handleSelectStoreMode(e.target.value)}
              style={{
                minWidth: 215,
                maxWidth: 260,
                fontWeight: 700,
                fontSize: 13,
                borderColor:
                  storeMode === 'closed'
                    ? '#fca5a5'
                    : storeMode === 'auto'
                    ? '#7dd3fc'
                    : '#6ee7b7',
                background:
                  storeMode === 'closed'
                    ? '#fef2f2'
                    : storeMode === 'auto'
                    ? '#f0f9ff'
                    : '#ecfdf5',
                color:
                  storeMode === 'closed'
                    ? '#b91c1c'
                    : storeMode === 'auto'
                    ? '#0369a1'
                    : '#047857',
              }}
            >
              <option value="open">🟢 Buka Sekarang</option>
              <option value="auto">🕒 Otomatis Jam Operasional</option>
              <option value="closed">🔴 Tutup Sementara</option>
            </select>

            <button
              type="button"
              className="btn btn-amber"
              disabled={syncing}
              onClick={handleSaveAndSync}
              style={{ padding: '9px 14px', fontSize: 12.5, whiteSpace: 'nowrap' }}
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Menyimpan...' : 'Simpan & Sync'}
            </button>
          </div>
        </div>

        {storeMode === 'auto' && (
          <div className="omni-fields-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            <div className="input-group">
              <label className="input-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={12} /> Jam Buka
              </label>
              <input
                className="input"
                type="time"
                value={storeOpenTime}
                onChange={(e) => setStoreOpenTime(e.target.value)}
              />
            </div>
            <div className="input-group">
              <label className="input-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Clock size={12} /> Jam Tutup
              </label>
              <input
                className="input"
                type="time"
                value={storeCloseTime}
                onChange={(e) => setStoreCloseTime(e.target.value)}
              />
            </div>
          </div>
        )}

        {(storeMode === 'closed' || storeMode === 'auto') && (
          <div className="input-group">
            <label className="input-label">Pesan Saat Toko Tutup (Opsional)</label>
            <input
              className="input"
              type="text"
              placeholder="Contoh: Maaf, kami sedang tutup. Buka kembali besok jam 08.00 ya! ☕"
              value={storeClosedMessage}
              onChange={(e) => setStoreClosedMessage(e.target.value)}
            />
          </div>
        )}
      </div>

      {/* Sub-Tabs Navigation: Delivery & QR | Voucher | Banner | Flash Sale */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
          gap: 8,
          background: '#ffffff',
          border: '1px solid var(--border)',
          borderRadius: 12,
          padding: 6,
        }}
      >
        {[
          { id: 'delivery', label: 'Delivery & QR', Icon: Truck },
          {
            id: 'voucher',
            label: `Voucher (${storeVouchers.filter((v) => v.is_active).length})`,
            Icon: Tag,
          },
          {
            id: 'banner',
            label: 'Banner Promo',
            Icon: Megaphone,
            activeDot: promoBannerEnabled,
          },
          {
            id: 'flashsale',
            label: `Flash Sale${flashSaleEnabled ? ` (${flashSaleItems.length})` : ''}`,
            Icon: Zap,
            activeDot: flashSaleEnabled,
          },
        ].map(({ id, label, Icon, activeDot }) => {
          const isActive = activeSubTab === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              style={{
                border: 'none',
                borderRadius: 9,
                padding: '9px 10px',
                fontSize: 12.5,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                background: isActive ? '#0f766e' : 'transparent',
                color: isActive ? '#ffffff' : 'var(--text-secondary)',
                transition: 'all 0.15s ease',
              }}
            >
              <Icon size={14} />
              <span>{label}</span>
              {activeDot && !isActive && (
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: '#10b981',
                    display: 'inline-block',
                  }}
                />
              )}
            </button>
          )
        })}
      </div>

      {/* SUB-TAB 1: Manajemen Voucher */}
      {activeSubTab === 'voucher' && (
      <div className="settings-section omni-card">
        <div className="omni-card-head">
          <div className="omni-icon-badge" style={{ background: 'rgba(15, 118, 110, 0.14)', color: '#0f766e' }}>
            <Tag size={18} />
          </div>
          <div>
            <div className="omni-card-title">Manajemen Voucher</div>
            <div className="omni-card-sub">
              Buat &amp; kelola kode voucher di sini. Banner Promo &amp; Reward Game otomatis mengambil dari daftar ini.
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSaveVoucher}
          style={{
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
            padding: 12,
            background: 'var(--bg-primary)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div className="omni-fields-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))' }}>
            <div className="input-group">
              <label className="input-label">Kode Voucher</label>
              <input
                className="input"
                type="text"
                required
                style={{ textTransform: 'uppercase' }}
                placeholder="Mis. NGOPIHEMAT"
                value={voucherFormCode}
                onChange={(e) => setVoucherFormCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              />
            </div>
            <div className="input-group">
              <label className="input-label">Tipe Diskon</label>
              <select
                className="input"
                value={voucherFormType}
                onChange={(e) => setVoucherFormType(e.target.value)}
              >
                <option value="fixed">Potongan (Rp)</option>
                <option value="percent">Persen (%)</option>
              </select>
            </div>
            <div className="input-group">
              <label className="input-label">
                {voucherFormType === 'percent' ? 'Diskon (%)' : 'Diskon (Rp)'}
              </label>
              <input
                className="input"
                type="number"
                required
                min="1"
                max={voucherFormType === 'percent' ? 100 : undefined}
                step="1"
                value={voucherFormValue}
                onChange={(e) => setVoucherFormValue(e.target.value)}
              />
            </div>
            <div className="input-group">
              <label className="input-label">Min. Belanja (Rp)</label>
              <input
                className="input"
                type="number"
                min="0"
                step="1"
                value={voucherFormMinSpend}
                onChange={(e) => setVoucherFormMinSpend(e.target.value)}
              />
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-amber omni-btn"
            disabled={savingVoucher}
          >
            <Plus size={15} />
            {savingVoucher ? 'Menyimpan Voucher...' : 'Simpan Voucher ke Cloud'}
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {voucherLoading ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Memuat daftar voucher...</div>
          ) : storeVouchers.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Belum ada voucher. Buat voucher pertama di form atas (contoh: NGOPIHEMAT).
            </div>
          ) : (
            storeVouchers.map((v) => (
              <div
                key={v.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '9px 12px',
                  borderRadius: 10,
                  background: v.is_active ? '#ffffff' : '#f8fafc',
                  border: v.is_active ? '1px solid #99f6e4' : '1px solid var(--border)',
                  opacity: v.is_active ? 1 : 0.65,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 13, color: '#0f766e', fontFamily: 'monospace' }}>
                      {v.code}
                    </strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: v.is_active ? '#d1fae5' : '#e2e8f0',
                        color: v.is_active ? '#047857' : '#475569',
                      }}
                    >
                      {v.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Diskon:{' '}
                    <strong>
                      {v.discount_type === 'percent'
                        ? `${v.discount_value}%`
                        : formatRp(v.discount_value)}
                    </strong>{' '}
                    • Min. belanja {formatRp(v.min_spend || 0)}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                    onClick={() => {
                      setVoucherFormCode(v.code)
                      setVoucherFormType(v.discount_type || 'fixed')
                      setVoucherFormValue(String(v.discount_value || 0))
                      setVoucherFormMinSpend(String(v.min_spend || 0))
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 9px' }}
                    onClick={() => handleToggleVoucherActive(v)}
                  >
                    {v.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 8px', color: '#dc2626' }}
                    onClick={() => handleDeleteVoucher(v)}
                    title="Hapus Voucher"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      )}

      {/* SUB-TAB 2: Banner Promo */}
      {activeSubTab === 'banner' && (
      <div className="settings-section omni-card">
        <div className="omni-card-head">
          <div className="omni-icon-badge" style={{ background: 'rgba(15, 118, 110, 0.14)', color: '#0f766e' }}>
            <Megaphone size={18} />
          </div>
          <div>
            <div className="omni-card-title">Banner Promo Halaman Order</div>
            <div className="omni-card-sub">
              Tampilkan banner promo menarik di bagian atas menu /order dan hubungkan dengan voucher aktif.
            </div>
          </div>
        </div>

        <label className={`omni-toggle-card ${promoBannerEnabled ? 'active' : ''}`}>
          <div>
            <div className="omni-toggle-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Megaphone size={14} /> Aktifkan Banner Promo
            </div>
            <div className="omni-toggle-desc">Tampil di atas daftar menu halaman /order</div>
          </div>
          <input
            type="checkbox"
            checked={promoBannerEnabled}
            onChange={(e) => setPromoBannerEnabled(e.target.checked)}
            className="omni-checkbox"
          />
        </label>

        {promoBannerEnabled && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: 12,
              background: 'var(--bg-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="omni-fields-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div className="input-group">
                <label className="input-label">Judul Banner</label>
                <input
                  className="input"
                  type="text"
                  placeholder="Contoh: Promo Ngopi Hemat!"
                  value={promoBannerTitle}
                  onChange={(e) => setPromoBannerTitle(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Voucher dari Manajemen Voucher (Opsional)</label>
                <select
                  className="input"
                  value={promoBannerVoucherCode}
                  onChange={(e) => setPromoBannerVoucherCode(e.target.value)}
                >
                  <option value="">— Tanpa Voucher —</option>
                  {storeVouchers
                    .filter((v) => v.is_active)
                    .map((v) => (
                      <option key={v.id} value={v.code}>
                        {v.code} — {v.discount_type === 'percent' ? `${v.discount_value}%` : formatRp(v.discount_value)} (Min. {formatRp(v.min_spend || 0)})
                      </option>
                    ))}
                  {promoBannerVoucherCode &&
                    !storeVouchers.some((v) => v.is_active && v.code === promoBannerVoucherCode) && (
                      <option value={promoBannerVoucherCode}>
                        {promoBannerVoucherCode} (belum terdaftar/nonaktif)
                      </option>
                    )}
                </select>
              </div>
            </div>
            <div className="input-group">
              <label className="input-label">Deskripsi Singkat</label>
              <input
                className="input"
                type="text"
                placeholder="Contoh: Diskon Rp 3.000 untuk semua menu kopi hari ini!"
                value={promoBannerSubtitle}
                onChange={(e) => setPromoBannerSubtitle(e.target.value)}
              />
            </div>
          </div>
        )}

        <button
          type="button"
          className="btn btn-amber omni-btn"
          disabled={syncing}
          onClick={handleSaveAndSync}
        >
          <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Menyimpan...' : 'Simpan Banner & Sinkronkan Cloud'}
        </button>
      </div>
      )}

      {/* SUB-TAB 3: Flash Sale Terjadwal */}
      {activeSubTab === 'flashsale' && (
      <div className="settings-section omni-card">
        <div className="omni-card-head">
          <div className="omni-icon-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#d97706' }}>
            <Zap size={18} />
          </div>
          <div>
            <div className="omni-card-title">Flash Sale Terjadwal</div>
            <div className="omni-card-sub">
              Menu diskon otomatis naik ke urutan paling atas dengan harga coret &amp; countdown saat jam Flash Sale aktif.
            </div>
          </div>
        </div>

        <label className={`omni-toggle-card ${flashSaleEnabled ? 'active' : ''}`}>
          <div>
            <div className="omni-toggle-title" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <Zap size={14} /> Aktifkan Flash Sale Terjadwal
            </div>
            <div className="omni-toggle-desc">Otomatis aktif &amp; selesai sesuai jadwal jam</div>
          </div>
          <input
            type="checkbox"
            checked={flashSaleEnabled}
            onChange={(e) => setFlashSaleEnabled(e.target.checked)}
            className="omni-checkbox"
          />
        </label>

        {flashSaleEnabled && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: 12,
              background: 'var(--bg-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
              Jadwal &amp; Produk Flash Sale ({flashSaleItems.length} menu dipilih)
            </div>
            <div className="omni-fields-grid" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
              <div className="input-group">
                <label className="input-label">Judul Flash Sale</label>
                <input
                  className="input"
                  type="text"
                  placeholder="Flash Sale Ngopi Siang"
                  value={flashSaleTitle}
                  onChange={(e) => setFlashSaleTitle(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Hari Berlaku</label>
                <select
                  className="input"
                  value={flashSaleDays}
                  onChange={(e) => setFlashSaleDays(e.target.value)}
                >
                  <option value="all">Setiap Hari</option>
                  <option value="weekday">Senin – Jumat (Weekday)</option>
                  <option value="weekend">Sabtu – Minggu (Weekend)</option>
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">Jam Mulai</label>
                <input
                  className="input"
                  type="time"
                  value={flashSaleStart}
                  onChange={(e) => setFlashSaleStart(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Jam Selesai</label>
                <input
                  className="input"
                  type="time"
                  value={flashSaleEnd}
                  onChange={(e) => setFlashSaleEnd(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                maxHeight: 230,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                paddingRight: 4,
              }}
            >
              {allProducts.map((prod) => {
                const entry = flashSaleItems.find((it) => Number(it.productId) === Number(prod.id))
                const checked = Boolean(entry)
                const base = Number(prod.priceDirect || 0)
                const discPct =
                  checked && base > 0 && entry.promoPrice < base
                    ? Math.round(((base - entry.promoPrice) / base) * 100)
                    : 0
                return (
                  <div
                    key={prod.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 10px',
                      borderRadius: 10,
                      background: checked ? '#fffbeb' : '#ffffff',
                      border: checked ? '1.5px solid #f59e0b' : '1px solid var(--border)',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        cursor: 'pointer',
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFlashSaleProduct(prod)}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                          {prod.name}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Harga normal: {formatRp(base)}
                          {discPct > 0 && (
                            <span style={{ color: '#d97706', fontWeight: 700, marginLeft: 6 }}>
                              (-{discPct}%)
                            </span>
                          )}
                        </div>
                      </div>
                    </label>
                    {checked && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Promo Rp</span>
                        <input
                          className="input"
                          type="number"
                          step="1"
                          min="0"
                          value={entry.promoPrice}
                          onChange={(e) => updateFlashSalePrice(prod.id, e.target.value)}
                          style={{ width: 96, padding: '5px 8px', fontSize: 12.5 }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <button
          type="button"
          className="btn btn-amber omni-btn"
          disabled={syncing}
          onClick={handleSaveAndSync}
        >
          <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Menyimpan...' : 'Simpan Flash Sale & Sinkronkan Cloud'}
        </button>
      </div>
      )}

      {/* SUB-TAB 4: Delivery, Ongkir, Mini Game & QR Meja */}
      {activeSubTab === 'delivery' && (
      <>
      {/* Card 1: Delivery, Ongkir & Mini Game */}
      <div className="settings-section omni-card">
        <div className="omni-card-head">
          <div className="omni-icon-badge">
            <Truck size={18} />
          </div>
          <div>
            <div className="omni-card-title">Pengaturan Delivery, Ongkir &amp; Mini Game</div>
            <div className="omni-card-sub">
              Atur radius gratis ongkir, tarif pengantaran, dan koordinat GPS kafe.
            </div>
          </div>
        </div>

        {/* Modern Toggle Cards */}
        <div className="omni-toggle-grid">
          <label className={`omni-toggle-card ${deliveryEnabled ? 'active' : ''}`}>
            <div>
              <div className="omni-toggle-title">Mode Delivery</div>
              <div className="omni-toggle-desc">Terima pesan antar langsung dari link bio IG</div>
            </div>
            <input
              type="checkbox"
              checked={deliveryEnabled}
              onChange={(e) => setDeliveryEnabled(e.target.checked)}
              className="omni-checkbox"
            />
          </label>

          <label className={`omni-toggle-card ${gameEnabled ? 'active' : ''}`}>
            <div>
              <div className="omni-toggle-title">Mini Game &amp; Voucher</div>
              <div className="omni-toggle-desc">Barista Rush &amp; reward voucher Rp 5.000</div>
            </div>
            <input
              type="checkbox"
              checked={gameEnabled}
              onChange={(e) => setGameEnabled(e.target.checked)}
              className="omni-checkbox"
            />
          </label>
        </div>

        {/* 3-Column Ongkir & Radius Inputs */}
        <div className="omni-fields-grid">
          <div className="input-group">
            <label className="input-label">Gratis Ongkir &lt; (KM)</label>
            <input
              className="input"
              type="number"
              step="0.5"
              min="0"
              value={freeRadiusKm}
              onChange={(e) => setFreeRadiusKm(e.target.value)}
            />
          </div>
          <div className="input-group">
            <label className="input-label">Ongkir Luar Radius (Rp)</label>
            <input
              className="input"
              type="number"
              step="1000"
              min="0"
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
            />
          </div>
          <div className="input-group">
            <label className="input-label">Maks. Jarak Delivery (KM)</label>
            <input
              className="input"
              type="number"
              step="1"
              min="1"
              value={maxDeliveryKm}
              onChange={(e) => setMaxDeliveryKm(e.target.value)}
            />
          </div>
        </div>

        {/* Configurable Point-Based Game Voucher Tiers */}
        {gameEnabled && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: 14,
              background: 'var(--bg-primary)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>
                  Skema Voucher Reward Game (Sesuai Poin)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Atur target poin dan nominal diskon (isi 0 jika tier tidak dipakai).
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label className="input-label" style={{ margin: 0 }}>Min. Belanja (Rp)</label>
                <input
                  className="input"
                  type="number"
                  step="1000"
                  min="0"
                  value={voucherMinSpend}
                  onChange={(e) => setVoucherMinSpend(e.target.value)}
                  style={{ width: 110, padding: '6px 10px', fontSize: 13 }}
                />
              </div>
            </div>

            <div className="omni-fields-grid">
              {voucherTiers.map((tier, idx) => {
                const activeVouchers = storeVouchers.filter((v) => v.is_active)
                const matchedVoucher = storeVouchers.find((v) => v.code === tier.code)
                return (
                  <div
                    key={idx}
                    style={{
                      background: '#ffffff',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                      padding: 10,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Tier {idx + 1} • <span style={{ color: 'var(--tosca)' }}>{tier.code || 'Belum dipilih'}</span>
                    </div>
                    <div className="input-group">
                      <label className="input-label">Pilih Voucher</label>
                      <select
                        className="input"
                        value={tier.code}
                        onChange={(e) => {
                          const selectedCode = e.target.value
                          const v = storeVouchers.find((item) => item.code === selectedCode)
                          setVoucherTiers((prev) =>
                            prev.map((t, i) =>
                              i === idx
                                ? {
                                    ...t,
                                    code: selectedCode,
                                    discount: v
                                      ? v.discount_type === 'percent'
                                        ? Number(t.discount || 2000)
                                        : Number(v.discount_value || 0)
                                      : 0,
                                  }
                                : t
                            )
                          )
                        }}
                      >
                        <option value="">— Nonaktif —</option>
                        {activeVouchers.map((v) => (
                          <option key={v.id} value={v.code}>
                            {v.code} ({v.discount_type === 'percent' ? `${v.discount_value}%` : formatRp(v.discount_value)})
                          </option>
                        ))}
                        {tier.code && !activeVouchers.some((v) => v.code === tier.code) && (
                          <option value={tier.code}>{tier.code}</option>
                        )}
                      </select>
                    </div>
                    <div className="input-group">
                      <label className="input-label">Min. Poin</label>
                      <input
                        className="input"
                        type="number"
                        step="100"
                        min="0"
                        value={tier.minPoints}
                        onChange={(e) => {
                          const val = Number(e.target.value || 0)
                          setVoucherTiers((prev) =>
                            prev.map((t, i) => (i === idx ? { ...t, minPoints: val } : t))
                          )
                        }}
                      />
                    </div>
                    {matchedVoucher ? (
                      <div style={{ fontSize: 11, color: '#0f766e', fontWeight: 600 }}>
                        Diskon: {matchedVoucher.discount_type === 'percent' ? `${matchedVoucher.discount_value}%` : formatRp(matchedVoucher.discount_value)} (dari Manajemen Voucher)
                      </div>
                    ) : (
                      <div className="input-group">
                        <label className="input-label">Diskon (Rp)</label>
                        <input
                          className="input"
                          type="number"
                          step="500"
                          min="0"
                          value={tier.discount}
                          onChange={(e) => {
                            const val = Number(e.target.value || 0)
                            setVoucherTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, discount: val } : t))
                            )
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Live Summary & GPS Status Pill */}
        <div className="omni-status-strip">
          <span>
            Skema aktif: <strong>Gratis Ongkir &lt; {freeRadiusKm || 0} km</strong> • Luar radius{' '}
            <strong>Rp {Number(deliveryFee || 0).toLocaleString('id-ID')}</strong> (maks. {maxDeliveryKm || 10} km)
          </span>
          {shopLat && shopLng ? (
            <span className="omni-gps-pill ok">
              <CheckCircle2 size={13} /> GPS Terpasang ({shopLat}, {shopLng})
            </span>
          ) : (
            <span className="omni-gps-pill warn">
              <MapPin size={13} /> GPS Toko belum diset
            </span>
          )}
        </div>

        {/* Uniform Equal-Width Action Buttons */}
        <div className="omni-btn-grid">
          <button
            type="button"
            className="btn btn-outline omni-btn"
            disabled={gpsLoading}
            onClick={handleCaptureShopGps}
          >
            <MapPin size={15} />
            {gpsLoading ? 'Mengambil GPS...' : 'Ambil Koordinat GPS Toko'}
          </button>

          <button
            type="button"
            className="btn btn-amber omni-btn"
            disabled={syncing}
            onClick={handleSaveAndSync}
          >
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Menyimpan...' : 'Simpan & Sinkronkan Cloud'}
          </button>
        </div>
      </div>

      {/* Card 2: Link Bio IG & Generator QR Meja */}
      <div className="settings-section omni-card">
        <div className="omni-card-head">
          <div className="omni-icon-badge">
            <QrCode size={18} />
          </div>
          <div>
            <div className="omni-card-title">Link Bio IG (Delivery) &amp; Generator QR Meja</div>
            <div className="omni-card-sub">
              Bagikan link di Instagram atau cetak QR untuk ditempel di meja pelanggan.
            </div>
          </div>
        </div>

        <div className="omni-qr-layout">
          {qrDataUrl && (
            <div className="omni-qr-preview">
              <img src={qrDataUrl} alt={`QR Meja ${tableInput}`} />
              <span className="omni-qr-tag">Meja {tableInput || '01'}</span>
            </div>
          )}

          <div className="omni-qr-controls">
            <div className="input-group">
              <label className="input-label">Nomor Meja untuk QR</label>
              <input
                className="input"
                type="text"
                value={tableInput}
                onChange={(e) => setTableInput(e.target.value)}
                placeholder="Contoh: 01, 02, Takeaway"
              />
            </div>

            <div className="omni-link-box">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span className="omni-link-label">Link Bio IG Delivery (Store: {storeCode})</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={copyBioLink}
                  style={{ padding: '4px 10px', fontSize: 11.5 }}
                >
                  {copiedBio ? <CheckCircle2 size={13} /> : <Copy size={13} />}
                  {copiedBio ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              <code>{bioDeliveryUrl}</code>
            </div>

            {/* Uniform 2x2 Equal-Width Buttons */}
            <div className="omni-btn-grid">
              <button
                type="button"
                className="btn btn-amber omni-btn"
                onClick={handleDownloadQr}
              >
                <Download size={15} /> Unduh QR PNG
              </button>
              <button
                type="button"
                className="btn btn-outline omni-btn"
                onClick={copyBioLink}
              >
                {copiedBio ? <CheckCircle2 size={15} /> : <Copy size={15} />}
                {copiedBio ? 'Link Tersalin' : 'Salin Link Bio IG'}
              </button>
              <a
                href={orderUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline omni-btn"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={15} /> Test /order
              </a>
              <a
                href={gameUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline omni-btn"
                style={{ textDecoration: 'none' }}
              >
                <Gamepad2 size={15} /> Test /game
              </a>
            </div>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  )
}
