// Web Push 發送器：由 DB 的 app.notify_push（pg_net）呼叫。
// 需要 secrets：PUSH_SECRET、VAPID_PUBLIC_KEY、VAPID_PRIVATE_KEY、VAPID_SUBJECT（mailto: 或 https:）。
// verify_jwt = false（見 config.toml），改用 x-push-secret 驗證。
import webpush from 'npm:web-push@3.6.7'

interface Sub {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  const n = Math.max(x.length, y.length)
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function isSub(v: unknown): v is Sub {
  const s = v as Sub
  return (
    !!s &&
    typeof s.endpoint === 'string' &&
    s.endpoint.startsWith('https://') &&
    typeof s.keys?.p256dh === 'string' &&
    typeof s.keys?.auth === 'string'
  )
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const secret = Deno.env.get('PUSH_SECRET') ?? ''
  const given = req.headers.get('x-push-secret') ?? ''
  if (!secret || !safeEqual(given, secret)) return json({ error: 'unauthorized' }, 401)

  const pub = Deno.env.get('VAPID_PUBLIC_KEY')
  const priv = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT')
  if (!pub || !priv || !subject) return json({ error: 'not_configured' }, 500)

  let payload: { title?: unknown; body?: unknown; url?: unknown; subscriptions?: unknown }
  try {
    payload = await req.json()
  } catch {
    return json({ error: 'bad_request' }, 400)
  }
  const subs = Array.isArray(payload.subscriptions) ? payload.subscriptions.filter(isSub) : []
  if (subs.length === 0) return json({ sent: 0, expired: [] })

  webpush.setVapidDetails(subject, pub, priv)
  const message = JSON.stringify({
    title: String(payload.title ?? ''),
    body: String(payload.body ?? ''),
    url: String(payload.url ?? '/'),
  })

  const expired: string[] = []
  let sent = 0
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(s, message, { TTL: 3600 })
        sent++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) expired.push(s.endpoint)
      }
    }),
  )
  return json({ sent, expired })
})
