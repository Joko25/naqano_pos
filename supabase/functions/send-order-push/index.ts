import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function sendPushToSubs(
  supabase: ReturnType<typeof createClient>,
  subs: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>,
  payload: string
) {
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

  return { sent, cleaned: expiredIds.length }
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
    const baseBody = `${order.customer_name || 'Tamu'} (${order.order_code || ''}) • Rp ${totalStr}`

    // 1. Send immediate first push right away
    const firstPayload = JSON.stringify({
      title: `🔔 Pesanan QR Meja ${order.table_no || ''}`,
      body: baseBody,
      url: '/pos',
      tag: order.id || 'naqano-qr-order',
    })
    const firstResult = await sendPushToSubs(supabase, subs, firstPayload)

    // 2. Schedule GoFood-style background repeat reminders every 12s (up to 4x)
    //    Stops immediately as soon as order is accepted (preparing) or rejected (canceled)!
    const repeatLoop = async () => {
      if (!order.id) return
      for (let attempt = 2; attempt <= 5; attempt++) {
        await sleep(12000)

        const { data: latest } = await supabase
          .from('self_service_orders')
          .select('status')
          .eq('id', order.id)
          .maybeSingle()

        if (!latest || latest.status !== 'pending') {
          break
        }

        const { data: freshSubs } = await supabase
          .from('push_subscriptions')
          .select('id, endpoint, p256dh, auth')
          .eq('store_code', storeCode)

        if (!freshSubs || freshSubs.length === 0) break

        const reminderPayload = JSON.stringify({
          title: `🔔 [${attempt}/5] Pesanan QR Meja ${order.table_no || ''} Menunggu!`,
          body: `${baseBody} — Segera terima di POS!`,
          url: '/pos',
          tag: order.id,
        })
        await sendPushToSubs(supabase, freshSubs, reminderPayload)
      }
    }

    // Use EdgeRuntime.waitUntil so response returns immediately while reminders continue in background
    const runtime = (globalThis as unknown as { EdgeRuntime?: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime
    if (runtime?.waitUntil) {
      runtime.waitUntil(repeatLoop())
    }

    return new Response(
      JSON.stringify({ ...firstResult, repeatScheduled: true }),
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
