// 瀏覽器端 Web Push：service worker 註冊、支援判斷、訂閱／取消訂閱。
// 實際的訂閱資料存取走 @/api/push（mock／supabase 兩種實作）。
import { apiMode } from '@/api/mode'
import { deletePushSubscription, getPushStatus, savePushSubscription } from '@/api/push'

export type PushState =
  | 'unsupported' // 瀏覽器沒有 Push／Notification API，或站台沒有設定 VAPID 金鑰
  | 'ios-needs-install' // iOS Safari 一般分頁：要先加入主畫面
  | 'denied' // 使用者在瀏覽器設定封鎖了通知
  | 'off'
  | 'on'

export function isIos(): boolean {
  const ua = navigator.userAgent
  // iPadOS 13+ 自稱 Macintosh，但有觸控點
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true
}

function browserSupportsPush(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function vapidKey(): string {
  return import.meta.env.VITE_VAPID_PUBLIC_KEY ?? ''
}

/** 只在 supabase 模式且瀏覽器支援 service worker 時註冊（mock／http 模式不註冊，避免干擾 demo）。 */
export function shouldRegisterServiceWorker(): boolean {
  return apiMode() === 'supabase' && 'serviceWorker' in navigator
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!shouldRegisterServiceWorker()) return null
  try {
    const base = import.meta.env.BASE_URL
    return await navigator.serviceWorker.register(`${base}sw.js`, { scope: base })
  } catch {
    return null
  }
}

function urlBase64ToBytes(b64: string): Uint8Array {
  const padded = (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function toBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return ''
  let s = ''
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL)
  return (await reg?.pushManager.getSubscription()) ?? null
}

async function syncToServer(sub: PushSubscription): Promise<void> {
  await savePushSubscription({
    endpoint: sub.endpoint,
    p256dh: toBase64Url(sub.getKey('p256dh')),
    auth: toBase64Url(sub.getKey('auth')),
    user_agent: navigator.userAgent.slice(0, 300),
  })
}

/** 目前這個裝置的通知狀態。 */
export async function getPushState(): Promise<PushState> {
  if (apiMode() === 'mock') return (await getPushStatus()).count > 0 ? 'on' : 'off'
  if (isIos() && !isStandalone()) return 'ios-needs-install'
  if (!browserSupportsPush() || !vapidKey()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  const sub = await currentSubscription().catch(() => null)
  if (!sub) return 'off'
  // 重新同步（同一裝置換帳號、或伺服器端資料遺失時補回）；失敗不影響狀態顯示
  await syncToServer(sub).catch(() => undefined)
  return 'on'
}

/** 開啟通知：要求權限、訂閱、存到後端。回傳最終狀態。 */
export async function enablePush(): Promise<PushState> {
  if (apiMode() === 'mock') {
    await savePushSubscription({ endpoint: 'https://mock.push.invalid/demo-device', p256dh: 'mock', auth: 'mock' })
    return 'on'
  }
  if (isIos() && !isStandalone()) return 'ios-needs-install'
  if (!browserSupportsPush() || !vapidKey()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'denied'
  if (permission !== 'granted') return 'off'
  const reg = (await registerServiceWorker()) && (await navigator.serviceWorker.ready)
  if (!reg) return 'unsupported'
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(vapidKey()) }))
  await syncToServer(sub)
  return 'on'
}

/** 關閉通知：取消瀏覽器訂閱並從後端刪除。 */
export async function disablePush(): Promise<PushState> {
  if (apiMode() === 'mock') {
    await deletePushSubscription('https://mock.push.invalid/demo-device')
    return 'off'
  }
  const sub = await currentSubscription().catch(() => null)
  if (sub) {
    await deletePushSubscription(sub.endpoint)
    await sub.unsubscribe().catch(() => false)
  }
  return 'off'
}

/** 登出／刪帳號前呼叫：刪後端紀錄並取消瀏覽器訂閱，避免下一位使用者收到上一位的推播。任何失敗只記錄，不拋錯。 */
export async function releasePushSubscription(): Promise<void> {
  if (apiMode() === 'mock' || !browserSupportsPush()) return
  try {
    const sub = await currentSubscription()
    if (!sub) return
    try {
      await deletePushSubscription(sub.endpoint)
    } catch (e) {
      console.warn('push: 刪除後端訂閱失敗', e)
    }
    await sub.unsubscribe()
  } catch (e) {
    console.warn('push: 取消瀏覽器訂閱失敗', e)
  }
}
