import { supabase } from '../lib/supabase'

const DEFAULT_VAPID_PUBLIC_KEY =
  'BLUIrDJmfoHBJuDAf8v61qalyRiZmtZBMhfYhbv2hiOjQ-prqD1QkZ5P1ov4GS3fTiXNVHd4xyxYjsZu3bXtOpk'

export function getVapidPublicKey() {
  return import.meta.env.VITE_VAPID_PUBLIC_KEY || DEFAULT_VAPID_PUBLIC_KEY
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

/**
 * Subscribe current kasir phone/browser to Web Push and persist to Supabase `push_subscriptions`.
 */
export async function subscribeDeviceToPush(storeCode) {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { ok: false, reason: 'unsupported' }
  }

  try {
    const reg = await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(getVapidPublicKey()),
      })
    }

    const json = sub.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, reason: 'invalid_subscription' }
    }

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        store_code: storeCode,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        user_agent: navigator.userAgent.slice(0, 180),
      },
      { onConflict: 'endpoint' }
    )

    if (error) {
      return { ok: false, reason: error.message }
    }

    return { ok: true }
  } catch (err) {
    return { ok: false, reason: err?.message || 'subscribe_failed' }
  }
}

/**
 * Fire-and-forget call to Vercel Serverless Function to push notification to all kasir phones.
 */
export function triggerOrderPush(storeCode, order) {
  try {
    fetch('/api/send-order-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeCode, order }),
    }).catch(() => {})
  } catch {
    // ignore
  }
}
