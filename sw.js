// 只處理推播通知；刻意不做任何快取，避免舊版本卡住。
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = {}
  }
  const title = data.title || '嘎哩伴讀'
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: new URL('icons/icon-192.png', self.registration.scope).href,
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const path = String((event.notification.data && event.notification.data.url) || '/').replace(/^\/+/, '')
  // scope 即部署的 base（例如 /CarryPartner/）；路由是 history 模式或 hash 模式都由網站自己處理
  const target = new URL(path, self.registration.scope).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope))
      if (open) {
        await open.focus()
        if ('navigate' in open) await open.navigate(target).catch(() => undefined)
        return
      }
      await self.clients.openWindow(target)
    }),
  )
})
