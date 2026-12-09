import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const vapidPublic =
      Deno.env.get('VAPID_PUBLIC_KEY') ||
      'BLUIrDJmfoHBJuDAf8v61qalyRiZmtZBMhfYhbv2hiOjQ-prqD1QkZ5P1ov4GS3fTiXNVHd4xyxYjsZu3bXtOpk'
    const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY')

    if (!vapidPrivate) {
      return new Response(
        JSON.stringify({ error: 'VAPID_PRIVATE_KEY belum diset di Supabase Secrets' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    webpush.setVapidDetails('mailto:admin@naqano.coffee', vapidPublic, vapidPrivate)

    const { storeCode, order } = await req.json()
    if (!storeCode || !order) {
      return new Response(
        JSON.stringify({ error: 'storeCode dan order wajib diisi' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    const { data: subs, error } = await supabase
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('store_code', storeCode)

    if (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    if (!subs || subs.length === 0) {
      return new Response(
        JSON.stringify({ sent: 0, message: 'No subscribers' }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const totalStr = Number(order.total || 0).toLocaleString('id-ID')
    const payload = JSON.stringify({
      title: `🔔 Pesanan QR Meja ${order.table_no || ''}`,
      body: `${order.customer_name || 'Tamu'} (${order.order_code || ''}) • Rp ${totalStr}`,
      url: '/pos',
      tag: order.id || 'naqano-qr-order',
    })

    let sent = 0
    const expiredIds: string[] = []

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
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.push(sub.id)
          }
        }
      })
    )

    if (expiredIds.length > 0) {
      await supabase.from('push_subscriptions').delete().in('id', expiredIds)
    }

    return new Response(
      JSON.stringify({ sent, cleaned: expiredIds.length }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Push failed'
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
