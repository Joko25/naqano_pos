import { useEffect, useState } from 'react'
import { buildGameIframeSrc, fetchPublicMenu, getStoreCode } from '../../utils/selfService'

export default function BaristaGamePage() {
  const storeCode = getStoreCode()
  const [menu, setMenu] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let active = true
    fetchPublicMenu(storeCode)
      .then((data) => {
        if (active && data && !data.notFound) {
          setMenu(data)
        }
      })
      .finally(() => {
        if (active) setReady(true)
      })
    return () => {
      active = false
    }
  }, [storeCode])

  const iframeSrc = buildGameIframeSrc(menu, storeCode)
  const orderHref = storeCode
    ? `/order?store=${encodeURIComponent(storeCode)}&mode=delivery`
    : '/order'

  return (
    <div
      style={{
        width: '100vw',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        background: '#083344',
      }}
    >
      <div
        style={{
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#083344',
          color: '#fff',
          fontSize: 13,
          fontWeight: 700,
        }}
      >
        <span>☕ {menu?.shopName || 'NAQANO'} Barista Rush</span>
        <a
          href={orderHref}
          style={{
            color: '#fff',
            background: '#0097b2',
            padding: '6px 12px',
            borderRadius: 999,
            textDecoration: 'none',
            fontSize: 12,
            fontWeight: 800,
          }}
        >
          🛒 Pesan Kopi Self-Service
        </a>
      </div>
      {ready ? (
        <iframe
          src={iframeSrc}
          title="NAQANO Barista Rush"
          style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }}
        />
      ) : (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#99f6e4',
            fontWeight: 700,
          }}
        >
          Memuat Barista Rush... ☕
        </div>
      )}
    </div>
  )
}
