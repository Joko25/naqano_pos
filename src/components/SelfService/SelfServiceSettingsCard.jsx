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
} from 'lucide-react'
import { getAllSettings, setSetting } from '../../db'
import {
  DEFAULT_GAME_VOUCHER_MIN_SPEND,
  DEFAULT_GAME_VOUCHER_TIERS,
  getLicenseFeatureFlags,
  getStoreCode,
  parseGameVoucherTiers,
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
  const [voucherTiers, setVoucherTiers] = useState(DEFAULT_GAME_VOUCHER_TIERS)
  const [voucherMinSpend, setVoucherMinSpend] = useState(String(DEFAULT_GAME_VOUCHER_MIN_SPEND))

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

  return (
    <div className="omni-settings-stack">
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
              {voucherTiers.map((tier, idx) => (
                <div
                  key={tier.code}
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
                    Tier {idx + 1} • <span style={{ color: 'var(--tosca)' }}>{tier.code}</span>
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
                </div>
              ))}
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
    </div>
  )
}
