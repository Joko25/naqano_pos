/* Background Web Push Handler for NAQANO POS (runs even when app is closed) */
self.addEventListener('push', (event) => {
  let payload = {
    title: '🔔 Pesanan QR Meja Baru!',
    body: 'Ada pesanan self-service baru masuk. Buka Antrean POS sekarang.',
    url: '/pos',
    tag: 'naqano-qr-order',
  }

  try {
    if (event.data) {
      const parsed = event.data.json()
      payload = { ...payload, ...parsed }
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text()
    }
  }

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Avoid duplicate OS push if POS tab is already open & focused
        const posFocused = clientList.some(
          (c) => c.focused && c.visibilityState === 'visible' && !c.url.includes('/order')
        )
        if (posFocused) return
        return self.registration.showNotification(payload.title, {
          body: payload.body,
          icon: '/game/assets/naqano-logo-cropped.png',
          badge: '/game/assets/naqano-logo-cropped.png',
          tag: payload.tag || 'naqano-qr-order',
          renotify: false,
          silent: false,
          vibrate: [300, 120, 300],
          requireInteraction: true,
          data: { url: payload.url || '/pos' },
        })
      })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = event.notification.data?.url || '/pos'

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes('/pos') && 'focus' in client) {
            return client.focus()
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl)
        }
      })
  )
})
