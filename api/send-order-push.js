import webpush from 'web-push'
import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL || 'https://acnodfounuteyoamfvtv.supabase.co'
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_zCVAP23BvCOY7HTAv0jA6w_8gduz-qp'

const VAPID_PUBLIC =
  process.env.VAPID_PUBLIC_KEY ||
  process.env.VITE_VAPID_PUBLIC_KEY ||
  'BLUIrDJmfoHBJuDAf8v61qalyRiZmtZBMhfYhbv2hiOjQ-prqD1QkZ5P1ov4GS3fTiXNVHd4xyxYjsZu3bXtOpk'

const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!VAPID_PRIVATE) {
    return res.status(500).json({
      error: 'VAPID_PRIVATE_KEY belum diset di Vercel Environment Variables',
    })
  }

  try {
    webpush.setVapidDetails(
      'mailto:admin@naqano.coffee',
      VAPID_PUBLIC,
      VAPID_PRIVATE
    )

    const { storeCode, order } = req.body || {}
    if (!storeCode || !order) {
      return res.status(400).json({ error: 'storeCode dan order wajib diisi' })
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
    const { data: subs, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('store_code', storeCode)

    if (error) {
      return res.status(500).json({ error: error.message })
    }

    if (!subs || subs.length === 0) {
      return res.status(200).json({ sent: 0, message: 'No subscribers' })
    }

    const totalStr = Number(order.total || 0).toLocaleString('id-ID')
    const payload = JSON.stringify({
      title: `🔔 Pesanan QR Meja ${order.table_no || ''}`,
      body: `${order.customer_name || 'Tamu'} (${order.order_code || ''}) • Rp ${totalStr}`,
      url: '/pos',
      tag: order.id || 'naqano-qr-order',
    })

    let sent = 0
    const expiredIds = []

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload
          )
          sent += 1
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            expiredIds.push(sub.id)
          }
        }
      })
    )

    if (expiredIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', expiredIds)
    }

    return res.status(200).json({ sent, cleaned: expiredIds.length })
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Push failed' })
  }
}
