import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { QrCode, RefreshCw, ExternalLink, Gamepad2, Download } from 'lucide-react'
import { getStoreCode, syncMenuToCloud } from '../../utils/selfService'
import { toast } from '../ui'

export default function SelfServiceSettingsCard() {
  const [syncing, setSyncing] = useState(false)
  const [tableInput, setTableInput] = useState('01')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const storeCode = getStoreCode()

  const baseUrl = window.location.origin
  const orderUrl = `${baseUrl}/order?meja=${encodeURIComponent(
    tableInput || '01'
  )}&store=${encodeURIComponent(storeCode)}`
  const gameUrl = `${baseUrl}/game`

  useEffect(() => {
    QRCode.toDataURL(orderUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#083344', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {})
  }, [orderUrl])

  async function handleSyncMenu() {
    setSyncing(true)
    try {
      const res = await syncMenuToCloud()
      toast.success(`Berhasil sinkronkan ${res.count} menu ke Self-Service Cloud! ☁️`)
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
      <h3 className="settings-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <QrCode size={18} /> Self-Service Order (QR Meja) & Mini Game
      </h3>

      <div className="db-card-grid" style={{ marginTop: 12 }}>
        <div className="db-card">
          <div className="db-info">
            <strong>1. Sinkronkan Menu ke Cloud</strong>
            <p>
              Unggah daftar produk, kategori, & add-on aktif ke Supabase agar tampil di HP
              customer (<code>/order</code>).
            </p>
          </div>
          <button
            type="button"
            className="btn btn-amber"
            disabled={syncing}
            onClick={handleSyncMenu}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Menu'}
          </button>
        </div>

        <div className="db-card" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 12 }}>
          <div className="db-info" style={{ width: '100%' }}>
            <strong>2. Generator QR Meja Customer</strong>
            <p>Ketik nomor meja (contoh: 01, 02, Takeaway) lalu unduh QR untuk ditempel di meja.</p>
          </div>

          <div style={{ display: 'flex', gap: 10, width: '100%', flexWrap: 'wrap', alignItems: 'center' }}>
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
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
            >
              <ExternalLink size={15} /> Test /order
            </a>
            <a
              href={gameUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-outline"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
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
    </div>
  )
}
