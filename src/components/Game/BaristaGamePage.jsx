export default function BaristaGamePage() {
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
        <span>☕ NAQANO Barista Rush</span>
        <a
          href="/order"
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
      <iframe
        src="/game/index.html"
        title="NAQANO Barista Rush"
        style={{ flex: 1, width: '100%', border: 'none', background: '#fff' }}
      />
    </div>
  )
}
