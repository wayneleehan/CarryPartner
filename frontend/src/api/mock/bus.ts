// 站內事件匯流排（spec §12.9.5）：handler commit 之後 publish，MockSocket 訂閱自己的使用者。
import type { WsServerEvent } from '@/api/types'

type Listener = (ev: WsServerEvent) => void

const subscribers = new Map<number, Set<Listener>>()
const connectListeners = new Set<(userId: number) => void>()

/** 訂閱某使用者的推播；回傳退訂函式。 */
export function subscribe(userId: number, fn: Listener): () => void {
  let set = subscribers.get(userId)
  if (!set) {
    set = new Set()
    subscribers.set(userId, set)
  }
  set.add(fn)
  return () => {
    const s = subscribers.get(userId)
    if (!s) return
    s.delete(fn)
    if (s.size === 0) subscribers.delete(userId)
  }
}

/** 非同步遞送（setTimeout 0），等同「commit 之後推播」。每位收件者拿到獨立複本。 */
export function publish(userIds: number[], envelope: WsServerEvent): void {
  const targets = [...new Set(userIds)]
  setTimeout(() => {
    for (const uid of targets) {
      for (const fn of [...(subscribers.get(uid) ?? [])]) fn(structuredClone(envelope))
    }
  }, 0)
}

/** 某使用者連上 WebSocket 時呼叫（腳本化的環境事件掛在這裡）。回傳取消註冊函式。 */
export function onConnect(fn: (userId: number) => void): () => void {
  connectListeners.add(fn)
  return () => {
    connectListeners.delete(fn)
  }
}

export function emitConnect(userId: number): void {
  for (const fn of [...connectListeners]) fn(userId)
}

/** 測試專用：清空所有訂閱與連線監聽。 */
export function resetBus(): void {
  subscribers.clear()
  connectListeners.clear()
}
