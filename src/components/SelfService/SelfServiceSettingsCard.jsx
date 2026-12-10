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
} from 'lucide-react'
import { getAllSettings, setSetting } from '../../db'
import {
  getLicenseFeatureFlags,
  getStoreCode,
  syncMenuToCloud,
} from '../../utils/selfService'
import { toast } from '../ui'

export default function SelfServiceSettingsCard() {
  const flags = getLicenseFeatureFlags()
  const [syncing, setSyncing] = useState(false)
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

  const storeCode = getStoreCode()
  const baseUrl = window.location.origin
  const orderUrl = `${baseUrl}/order?meja=${encodeURIComponent(
    tableInput || '01'
  )}&store=${encodeURIComponent(storeCode)}`
  const bioDeliveryUrl = `${baseUrl}/order?store=${encodeURIComponent(storeCode)}`
  const gameUrl = `${baseUrl}/game`

  useEffect(() => {
    getAllSettings().then((s) => {
      if (s.deliveryEnabled !== undefined) setDeliveryEnabled(s.deliveryEnabled !== 'false')
      if (s.gameEnabled !== undefined) setGameEnabled(s.gameEnabled !== 'false')
      if (s.shopLat) setShopLat(String(s.shopLat))
      if (s.shopLng) setShopLng(String(s.shopLng))
      if (s.freeDeliveryRadiusKm !== undefined) setFreeRadiusKm(String(s.freeDeliveryRadiusKm))
      if (s.deliveryFee !== undefined) setDeliveryFee(String(s.deliveryFee))
      if (s.maxDeliveryKm !== undefined) setMaxDeliveryKm(String(s.maxDeliveryKm))
    })
  }, [])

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
        toast.success('Koordinat GPS toko berhasil diambil! Jangan lupa klik Simpan & Sinkronkan.')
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
      ])
      const res = await syncMenuToCloud()
      toast.success(`Berhasil simpan config Delivery & sinkronkan ${res.count} menu ke Cloud! ☁️`)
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

  return (
    <div className="settings-section" style={{ marginTop: 20 }}>
      <h3
        className="settings-section-title"
        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
      >
        <QrCode size={18} /> Omnichannel: Self-Service QR, Delivery & Mini Game
      </h3>

      {!flags.enableSelfService ? (
        <div
          className="db-card"
          style={{ marginTop: 12, border: '1.5px dashed #f59e0b', background: '#fffbeb' }}
        >
          <div className="db-info">
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b45309' }}>
              <Lock size={15} /> Fitur Khusus Paket PRO (Lisensi Saat Ini: {flags.tier})
            </strong>
            <p>
              Upgrade lisensi BestariPOS ke paket <strong>PRO</strong> untuk mengaktifkan
              QR Self-Service Meja, Pesan Antar Delivery (0% Komisi), dan Mini Game Loyalty.
            </p>
          </div>
        </div>
      ) : (
        <div className="db-card-grid" style={{ marginTop: 12 }}>
          {/* Delivery & Ongkir Config Card */}
          <div
            className="db-card"
            style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 12 }}
          >
            <div className="db-info" style={{ width: '100%' }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Truck size={16} /> 1. Pengaturan Delivery, Ongkir & Mini Game
              </strong>
              <p>
                Atur radius <strong>Gratis Ongkir</strong> (default &lt; 3 km), tarif flat di luar radius,
                dan koordinat GPS kafe agar jarak customer terhitung otomatis.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, fontWeight: 700 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={deliveryEnabled}
                  onChange={(e) => setDeliveryEnabled(e.target.checked)}
                />
                Aktifkan Mode Delivery 🛵
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={gameEnabled}
                  onChange={(e) => setGameEnabled(e.target.checked)}
                />
                Aktifkan Mini Game + Voucher 🎮
              </label>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: 10,
                width: '100%',
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                Gratis Ongkir &lt; (KM)
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={freeRadiusKm}
                  onChange={(e) => setFreeRadiusKm(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1.5px solid #cbd5e1' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                Ongkir Luar Radius (Rp)
                <input
                  type="number"
                  step="1000"
                  min="0"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1.5px solid #cbd5e1' }}
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 700 }}>
                Maks. Jarak Delivery (KM)
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={maxDeliveryKm}
                  onChange={(e) => setMaxDeliveryKm(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 10, border: '1.5px solid #cbd5e1' }}
                />
              </label>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={gpsLoading}
                onClick={handleCaptureShopGps}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <MapPin size={15} />
                {gpsLoading
                  ? 'Mengambil GPS...'
                  : shopLat && shopLng
                  ? `📍 GPS Toko (${shopLat}, ${shopLng})`
                  : '📍 Ambil Koordinat GPS Toko'}
              </button>

              <button
                type="button"
                className="btn btn-amber"
                disabled={syncing}
                onClick={handleSaveAndSync}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
                {syncing ? 'Menyimpan & Sinkronkan...' : 'Simpan & Sinkronkan Menu ke Cloud'}
              </button>
            </div>
          </div>

          {/* QR Meja & Link Bio IG Delivery */}
          <div
            className="db-card"
            style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 12 }}
          >
            <div className="db-info" style={{ width: '100%' }}>
              <strong>2. Link Bio IG (Delivery) & Generator QR Meja</strong>
              <p>
                Pasang link Delivery di bio Instagram, atau cetak QR khusus per meja untuk Dine-In.
              </p>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '8px 12px',
                borderRadius: 12,
                background: '#f0fdfa',
                border: '1px solid #99f6e4',
                width: '100%',
                fontSize: 12,
                flexWrap: 'wrap',
              }}
            >
              <span style={{ wordBreak: 'break-all' }}>
                <strong>🛵 Link Bio IG Delivery:</strong> <code>{bioDeliveryUrl}</code>
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  navigator.clipboard?.writeText(bioDeliveryUrl)
                  toast.success('Link Delivery disalin! Tinggal tempel di bio IG.')
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <Copy size={13} /> Salin Link
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 10,
                width: '100%',
                flexWrap: 'wrap',
                alignItems: 'center',
              }}
            >
              <input
                type="text"
                value={tableInput}
                onChange={(e) => setTableInput(e.target.value)}
                placeholder="Nomor Meja (mis. 01)"
                style={{
                  padding: '9px 12px',
                  borderRadius: 10,
                  border: '1.5px solid rgba(148,163,184,0.4)',
                  fontSize: 14,
                  minWidth: 140,
                }}
              />
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleDownloadQr}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Download size={15} /> Unduh QR PNG
              </button>
              <a
                href={orderUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  textDecoration: 'none',
                }}
              >
                <ExternalLink size={15} /> Test /order
              </a>
              <a
                href={gameUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  textDecoration: 'none',
                }}
              >
                <Gamepad2 size={15} /> Test /game
              </a>
            </div>

            {qrDataUrl && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: 12,
                  borderRadius: 14,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  width: '100%',
                }}
              >
                <img
                  src={qrDataUrl}
                  alt={`QR Meja ${tableInput}`}
                  style={{ width: 96, height: 96, borderRadius: 10, background: '#fff' }}
                />
                <div style={{ fontSize: 12, color: '#475569', wordBreak: 'break-all' }}>
                  <div style={{ fontWeight: 800, color: '#083344', marginBottom: 4 }}>
                    Meja {tableInput || '01'} • Store: {storeCode}
                  </div>
                  <code>{orderUrl}</code>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
