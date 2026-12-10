import { useState } from 'react'
import {
  Menu,
  X,
  CheckCircle2,
  Utensils,
  QrCode,
  Bike,
  Gamepad2,
  BellRing,
  CreditCard,
  WifiOff,
  Calculator,
  Printer,
  CloudUpload,
  ShieldCheck,
  Sliders,
  ArrowRight,
  MessageCircle,
} from 'lucide-react'
import './LandingPage.css'

const MARQUEE_HIGHLIGHTS = [
  'Kasir Offline-First',
  'QR Self-Service Meja',
  'Delivery Mandiri 0% Komisi',
  'Hitung Ongkir GPS Otomatis',
  'QRIS Dinamis & Transfer Bank',
  'Alarm Pesanan PWA',
  'Mini-Game Barista Rush + Voucher',
  'Cetak Struk Bluetooth BLE',
]

const OMNICHANNEL_PILLARS = [
  {
    icon: QrCode,
    title: 'QR Self-Service Meja',
    desc: 'Pelanggan cukup scan QR di meja untuk memilih menu berfoto, varian Ice/Hot & add-on, lalu memantau progres pesanan langsung dari HP.',
    bullets: [
      'Tanpa install aplikasi tambahan',
      'Status pesanan real-time & tambah pesanan',
      'Riwayat order & 1-klik Pesan Lagi',
    ],
  },
  {
    icon: Bike,
    title: 'Delivery Mandiri 0% Komisi',
    desc: 'Terima pesan antar langsung dari link bio Instagram atau WhatsApp tanpa potongan komisi aplikasi 20–30%.',
    bullets: [
      'Hitung jarak otomatis via GPS pelanggan',
      'Atur gratis ongkir radius (mis. < 3 km)',
      'Auto-simpan alamat & data untuk reorder cepat',
    ],
  },
  {
    icon: Gamepad2,
    title: 'Mini-Game Loyalty (Barista Rush)',
    desc: 'Ubah waktu tunggu pelanggan menjadi pengalaman seru sekaligus mendorong repeat order dengan voucher berdasarkan skor.',
    bullets: [
      '3 tier voucher otomatis sesuai poin',
      'Nominal diskon & target poin bebas diatur',
      'Kode voucher langsung valid saat checkout',
    ],
  },
]

const FEATURES = [
  {
    icon: WifiOff,
    title: 'Kasir Cepat & Offline-First',
    desc: 'Transaksi kasir tetap berjalan lancar meski internet toko terputus, dan tersinkron otomatis saat kembali online.',
  },
  {
    icon: BellRing,
    title: 'Alarm Pesanan & Push PWA',
    desc: 'Notifikasi suara berulang ala merchant delivery muncul di HP kasir saat order QR/Delivery masuk — bahkan saat PWA ditutup.',
  },
  {
    icon: CreditCard,
    title: 'QRIS Dinamis, Transfer & COD',
    desc: 'QRIS otomatis mengisi nominal tepat sesuai total belanja. Mendukung Transfer Bank dengan salin rekening & konfirmasi pembayaran.',
  },
  {
    icon: Calculator,
    title: 'HPP Otomatis & Laporan Laba',
    desc: 'Catat harga modal per produk dan pantau omzet harian, margin kotor, hingga laporan keuangan siap ekspor.',
  },
  {
    icon: Sliders,
    title: 'Varian, Add-On & Harga Ojol',
    desc: 'Atur harga jual langsung berbeda dari GoFood, GrabFood, dan ShopeeFood, lengkap dengan opsi suhu dan topping tambahan.',
  },
  {
    icon: Printer,
    title: 'Cetak Struk Bluetooth BLE',
    desc: 'Cetak struk thermal 58mm/80mm langsung dari browser ke printer Bluetooth tanpa aplikasi tambahan, atau kirim struk via WhatsApp.',
  },
  {
    icon: ShieldCheck,
    title: 'Multi-Role Owner & Kasir',
    desc: 'Pisahkan akses PIN Owner dan Kasir agar laporan keuangan, HPP, dan pengaturan inti toko tetap terlindungi.',
  },
  {
    icon: CloudUpload,
    title: 'Sinkronisasi & Backup Cloud',
    desc: 'Sinkronkan menu, foto produk, QRIS, rekening bank, dan konfigurasi delivery ke cloud dalam satu klik.',
  },
  {
    icon: Utensils,
    title: 'Layar Antrean Dapur & Barista',
    desc: 'Kelola antrean pesanan kasir, QR meja, dan delivery dalam satu layar terpadu dari status Menunggu hingga Diantar.',
  },
]

const FAQS = [
  {
    q: 'Apakah ada biaya langganan bulanan atau potongan per transaksi?',
    a: 'Tidak ada. BestariPOS menggunakan model lisensi sekali bayar dan 0% komisi untuk pesanan QR Self-Service maupun Delivery mandiri dari link bio IG.',
  },
  {
    q: 'Apakah pelanggan harus download aplikasi untuk memesan?',
    a: 'Tidak perlu. Pelanggan cukup scan QR di meja atau klik link bio Instagram, langsung terbuka di browser HP dengan tampilan menu berfoto.',
  },
  {
    q: 'Apakah kasir tetap bisa berjalan kalau Wi-Fi kedai mati?',
    a: 'Ya. Transaksi kasir POS dan database lokal berjalan 100% offline di perangkat. Fitur QR Self-Service, Delivery, dan Cloud Sync akan kembali aktif saat online.',
  },
  {
    q: 'Printer thermal apa saja yang didukung?',
    a: 'Mendukung printer thermal Bluetooth 58mm dan 80mm secara langsung via Web Bluetooth (BLE) maupun dialog cetak sistem perangkat.',
  },
]

const SHOWCASE_MODES = {
  pos: {
    barTitle: 'BestariPOS • Layar Kasir & Antrean',
    orderCode: 'Order #NQ-4821',
    modeLabel: 'Delivery',
    payLabel: 'QRIS Lunas',
    total: 'Rp 68.000',
    toastTitle: 'Pesanan Baru Masuk',
    toastSub: 'Alarm kasir berbunyi + bukti bayar QRIS otomatis masuk ke antrean.',
  },
  delivery: {
    barTitle: 'Link Bio IG • Pesan Antar 0% Komisi',
    orderCode: 'Jarak 1.8 km',
    modeLabel: 'Gratis Ongkir',
    payLabel: 'QRIS / Transfer',
    total: 'Rp 68.000',
    toastTitle: 'GPS Otomatis Terhitung',
    toastSub: 'Radius di bawah 3 km otomatis gratis ongkir, alamat tersimpan untuk reorder.',
  },
  game: {
    barTitle: 'Barista Rush • Mini-Game Loyalty',
    orderCode: 'Skor 1.450 Poin',
    modeLabel: 'Tier 2 Aktif',
    payLabel: 'Voucher BARISTA2',
    total: '-Rp 2.000',
    toastTitle: 'Reward Voucher Otomatis',
    toastSub: 'Pelanggan main sambil menunggu, langsung dapat kode diskon sesuai poin.',
  },
}

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [showcaseTab, setShowcaseTab] = useState('pos')

  const activeShowcase = SHOWCASE_MODES[showcaseTab]

  const waUrl =
    'https://wa.me/6281234567890?text=' +
    encodeURIComponent('Halo BestariPOS, saya ingin konsultasi / pesan lisensi POS untuk usaha saya.')

  return (
    <div className="lp-root">
      {/* Ambient Animated Background */}
      <div className="lp-ambient" aria-hidden="true">
        <div className="lp-orb lp-orb-1" />
        <div className="lp-orb lp-orb-2" />
        <div className="lp-orb lp-orb-3" />
      </div>

      {/* Sticky Glass Navbar */}
      <nav className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <a href="#" className="lp-brand">
            <span className="lp-brand-mark">
              <Utensils size={17} />
            </span>
            Bestari<span>POS</span>
          </a>

          <div className="lp-nav-links">
            <a href="#omnichannel">Omnichannel</a>
            <a href="#fitur">Fitur</a>
            <a href="#harga">Harga</a>
            <a href="#faq">FAQ</a>
          </div>

          <div className="lp-nav-actions">
            <a href="/pos" className="lp-btn lp-btn-outline">
              Masuk POS
            </a>
            <a href="/order?store=bestaridemo24" className="lp-btn lp-btn-primary">
              Demo Order
            </a>
          </div>

          <button
            type="button"
            className="lp-mobile-toggle"
            aria-label="Menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        <div className={`lp-mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
          <a href="#omnichannel" className="lp-m-link" onClick={() => setMobileMenuOpen(false)}>
            Omnichannel
          </a>
          <a href="#fitur" className="lp-m-link" onClick={() => setMobileMenuOpen(false)}>
            Fitur Lengkap
          </a>
          <a href="#harga" className="lp-m-link" onClick={() => setMobileMenuOpen(false)}>
            Harga &amp; Paket
          </a>
          <a href="#faq" className="lp-m-link" onClick={() => setMobileMenuOpen(false)}>
            FAQ
          </a>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
            <a href="/pos" className="lp-btn lp-btn-outline">
              Masuk POS
            </a>
            <a href="/order?store=bestaridemo24" className="lp-btn lp-btn-primary">
              Demo Order
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="lp-hero">
        <div className="lp-container lp-hero-grid">
          <div className="lp-reveal">
            <div className="lp-eyebrow">
              <span className="lp-live-wrap">
                <span className="lp-live-ping" />
                <span className="lp-live-core" />
              </span>
              POS Kasir + QR Meja + Delivery 0% Komisi
            </div>
            <h1>
              Kelola Bisnis F&amp;B <br />
              <span className="lp-grad">Cepat, Rapi &amp; Omnichannel.</span>
            </h1>
            <p className="lp-hero-sub">
              Aplikasi kasir offline-first untuk kedai kopi dan restoran — dilengkapi QR
              Self-Service meja, Pesan Antar Delivery langsung dari bio Instagram, QRIS dinamis,
              alarm pesanan PWA, hingga mini-game loyalty. Sekali beli, tanpa biaya bulanan.
            </p>
            <div className="lp-hero-cta">
              <a href="/pos" className="lp-btn lp-btn-primary lp-btn-lg">
                Buka Aplikasi POS <ArrowRight size={16} />
              </a>
              <a href="/order?store=bestaridemo24" className="lp-btn lp-btn-outline lp-btn-lg">
                Lihat Demo Order Customer
              </a>
            </div>
            <div className="lp-hero-proof">
              <span className="lp-proof-item">
                <CheckCircle2 size={15} color="#2dd4bf" /> Tanpa biaya bulanan
              </span>
              <span className="lp-proof-item">
                <CheckCircle2 size={15} color="#2dd4bf" /> 0% komisi delivery
              </span>
              <span className="lp-proof-item">
                <CheckCircle2 size={15} color="#2dd4bf" /> Jalan 100% offline
              </span>
            </div>
          </div>

          {/* Interactive Product Preview */}
          <div className="lp-preview-stage lp-reveal lp-delay-2">
            <div className="lp-showcase-tabs" role="tablist">
              <button
                type="button"
                className={`lp-showcase-tab ${showcaseTab === 'pos' ? 'active' : ''}`}
                onClick={() => setShowcaseTab('pos')}
              >
                Kasir POS
              </button>
              <button
                type="button"
                className={`lp-showcase-tab ${showcaseTab === 'delivery' ? 'active' : ''}`}
                onClick={() => setShowcaseTab('delivery')}
              >
                Delivery 0%
              </button>
              <button
                type="button"
                className={`lp-showcase-tab ${showcaseTab === 'game' ? 'active' : ''}`}
                onClick={() => setShowcaseTab('game')}
              >
                Mini-Game
              </button>
            </div>

            <div className="lp-pos-frame">
              <div className="lp-pos-bar">
                <div className="lp-pos-dots">
                  <span style={{ background: '#ef4444' }} />
                  <span style={{ background: '#f59e0b' }} />
                  <span style={{ background: '#10b981' }} />
                </div>
                <span>{activeShowcase.barTitle}</span>
                <span style={{ color: '#2dd4bf' }}>Live</span>
              </div>
              <div className="lp-pos-body">
                <div className="lp-pos-menu">
                  <div className="lp-mini-tile">
                    <span className="lp-mini-tag">Signature</span>
                    <div className="lp-mini-name">Kopi Susu Gula Aren</div>
                    <div className="lp-mini-price">Rp 22.000</div>
                  </div>
                  <div className="lp-mini-tile">
                    <span className="lp-mini-tag">Non-Coffee</span>
                    <div className="lp-mini-name">Matcha Ceremonial</div>
                    <div className="lp-mini-price">Rp 28.000</div>
                  </div>
                  <div className="lp-mini-tile">
                    <span className="lp-mini-tag">Espresso</span>
                    <div className="lp-mini-name">Iced Americano</div>
                    <div className="lp-mini-price">Rp 18.000</div>
                  </div>
                  <div className="lp-mini-tile">
                    <span className="lp-mini-tag">Pastry</span>
                    <div className="lp-mini-name">Butter Croissant</div>
                    <div className="lp-mini-price">Rp 24.000</div>
                  </div>
                </div>
                <div className="lp-pos-cart">
                  <div>
                    <div className="lp-cart-head">
                      <span>{activeShowcase.orderCode}</span>
                      <span style={{ color: '#2dd4bf' }}>{activeShowcase.modeLabel}</span>
                    </div>
                    <div className="lp-cart-list" style={{ marginTop: 8 }}>
                      <div className="lp-cart-row">
                        <span>2x Kopi Susu Aren</span>
                        <strong>Rp 44.000</strong>
                      </div>
                      <div className="lp-cart-row">
                        <span>1x Croissant</span>
                        <strong>Rp 24.000</strong>
                      </div>
                      <div className="lp-cart-row" style={{ color: '#34d399' }}>
                        <span>Ongkir (&lt; 3 km)</span>
                        <strong>Gratis</strong>
                      </div>
                    </div>
                  </div>
                  <div className="lp-cart-pay">
                    <span>{activeShowcase.payLabel}</span>
                    <span>{activeShowcase.total}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="lp-phone-card">
              <span className="lp-phone-pill">
                <BellRing size={13} /> {activeShowcase.toastTitle}
              </span>
              <div className="lp-phone-sub">{activeShowcase.toastSub}</div>
            </div>
          </div>
        </div>
      </section>

      {/* Smooth Marquee Bar */}
      <div className="lp-marquee-wrap">
        <div className="lp-marquee-track">
          {[...Array(2)].map((_, loopIdx) => (
            <div key={loopIdx} style={{ display: 'flex', gap: 44 }}>
              {MARQUEE_HIGHLIGHTS.map((item) => (
                <span key={`${loopIdx}-${item}`} className="lp-marquee-item">
                  <span className="lp-marquee-dot" />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Omnichannel Pillars */}
      <section id="omnichannel" className="lp-section">
        <div className="lp-container">
          <div className="lp-sec-head center">
            <div className="lp-sec-kicker">Omnichannel F&amp;B</div>
            <h2 className="lp-sec-title">Satu sistem untuk kasir, meja, dan delivery mandiri.</h2>
            <p className="lp-sec-desc">
              Bukan sekadar mesin kasir. BestariPOS membantu Anda menerima pesanan langsung dari
              pelanggan tanpa ketergantungan penuh pada komisi aplikasi pengantaran.
            </p>
          </div>

          <div className="lp-pillars">
            {OMNICHANNEL_PILLARS.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="lp-pillar-card">
                  <div className="lp-icon-box">
                    <Icon size={21} />
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                  <ul className="lp-pillar-list">
                    {item.bullets.map((b) => (
                      <li key={b}>
                        <CheckCircle2 size={14} color="#2dd4bf" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Full Feature Matrix */}
      <section id="fitur" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-sec-head center">
            <div className="lp-sec-kicker">Fitur Lengkap</div>
            <h2 className="lp-sec-title">Dirancang untuk ritme kerja kedai sehari-hari.</h2>
            <p className="lp-sec-desc">
              Semua kebutuhan kasir, dapur, pembayaran, hingga laporan keuangan tersedia rapi dan
              cepat digunakan oleh tim Anda.
            </p>
          </div>

          <div className="lp-features-grid">
            {FEATURES.map((feat) => {
              const Icon = feat.icon
              return (
                <div key={feat.title} className="lp-feat-card">
                  <div className="lp-icon-box">
                    <Icon size={19} />
                  </div>
                  <h4>{feat.title}</h4>
                  <p>{feat.desc}</p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="harga" className="lp-section">
        <div className="lp-container">
          <div className="lp-sec-head center">
            <div className="lp-sec-kicker">Harga Transparan</div>
            <h2 className="lp-sec-title">Investasi sekali, untung berkali-kali.</h2>
            <p className="lp-sec-desc">
              Bebaskan usaha Anda dari tagihan langganan bulanan software kasir.
            </p>
          </div>

          <div className="lp-pricing-grid">
            <div className="lp-price-card">
              <h3>Lisensi Software PRO</h3>
              <p className="lp-price-sub">Cocok jika Anda sudah memiliki HP, tablet, atau laptop.</p>
              <div className="lp-price-val">
                Rp 599rb <span>/ selamanya</span>
              </div>
              <ul className="lp-price-list">
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Semua fitur Kasir POS Offline-First</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> QR Self-Service Meja &amp; Link Bio Delivery</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> QRIS Dinamis, Transfer Bank &amp; Alarm PWA</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Mini-Game Barista Rush + Voucher Poin</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Cetak Struk Bluetooth &amp; Cloud Backup</li>
              </ul>
              <a href={waUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-outline lp-btn-lg">
                Pesan Lisensi PRO
              </a>
            </div>

            <div className="lp-price-card featured">
              <span className="lp-price-badge">Paling Diminati</span>
              <h3>Paket Usaha Siap Pakai</h3>
              <p className="lp-price-sub">Terima beres dengan perangkat kasir terpasang penuh.</p>
              <div className="lp-price-val">
                Rp 3.499rb <span>/ paket</span>
              </div>
              <ul className="lp-price-list">
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Lisensi BestariPOS PRO Omnichannel</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Tablet Android 8&quot; + Stand Holder</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Printer Thermal Bluetooth 58mm</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Setup Menu, QR Meja &amp; Link Bio IG</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Pendampingan awal operasional kasir</li>
              </ul>
              <a href={waUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-primary lp-btn-lg">
                Pesan Paket Lengkap
              </a>
            </div>

            <div className="lp-price-card">
              <h3>Custom &amp; Multi-Outlet</h3>
              <p className="lp-price-sub">Untuk brand F&amp;B yang butuh penyesuaian khusus.</p>
              <div className="lp-price-val">
                Custom <span>/ kebutuhan</span>
              </div>
              <ul className="lp-price-list">
                <li><CheckCircle2 size={15} color="#2dd4bf" /> White-label domain &amp; branding toko</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Custom fitur &amp; integrasi WhatsApp/API</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Laporan konsolidasi multi-cabang</li>
                <li><CheckCircle2 size={15} color="#2dd4bf" /> Dukungan teknis prioritas</li>
              </ul>
              <a href={waUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-outline lp-btn-lg">
                Diskusi Kebutuhan
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="lp-section lp-section-alt">
        <div className="lp-container">
          <div className="lp-sec-head center">
            <div className="lp-sec-kicker">Pertanyaan Umum</div>
            <h2 className="lp-sec-title">Hal yang sering ditanyakan pemilik usaha.</h2>
          </div>

          <div className="lp-faq-grid">
            {FAQS.map((item) => (
              <div key={item.q} className="lp-faq-item">
                <h4>{item.q}</h4>
                <p>{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section id="kontak" className="lp-section">
        <div className="lp-container">
          <div className="lp-cta-box">
            <div>
              <h2>Siap rapikan operasional kasir &amp; order online toko Anda?</h2>
              <p>
                Coba langsung aplikasi POS atau hubungi tim kami via WhatsApp untuk demo singkat
                dan konsultasi paket yang paling sesuai.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a href="/pos" className="lp-btn lp-btn-primary lp-btn-lg">
                Coba POS Sekarang
              </a>
              <a href={waUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-outline lp-btn-lg">
                <MessageCircle size={16} /> Chat WhatsApp
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#ffffff' }}>
            <span className="lp-brand-mark" style={{ width: 26, height: 26 }}>
              <Utensils size={13} />
            </span>
            BestariPOS
          </div>
          <div>© 2026 BestariPOS Indonesia. Sistem kasir &amp; omnichannel untuk UMKM F&amp;B.</div>
          <div className="lp-footer-links">
            <a href="/pos">Aplikasi POS</a>
            <a href="/order?store=bestaridemo24">Demo Order</a>
            <a href={waUrl} target="_blank" rel="noreferrer">WhatsApp</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
