// 即時連線 store（spec §8.5）。store 不分 mock 與否：連線一律走 createSocket。
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getUnreadCount } from '@/api/messages'
import { createSocket, type WebSocketLike } from '@/api/socket'
import type { WsServerEvent } from '@/api/types'
import { useAuthStore } from '@/stores/auth'

const PING_INTERVAL_MS = 25_000
const MAX_BACKOFF_MS = 30_000
const JITTER_MS = 500
const CLOSE_UNAUTHORIZED = 4401
const OPEN_STATE = 1

/** 重連退避：min(30000, 1000 * 2^attempt) 加 0–500ms 抖動，總和不超過 30000。 */
export function backoffDelay(attempt: number, rand: () => number = Math.random): number {
  const base = 1000 * 2 ** attempt
  return Math.min(MAX_BACKOFF_MS, base + Math.floor(rand() * JITTER_MS))
}

export type RealtimeEventType = WsServerEvent['type'] | 'resync'

export type RealtimeData<T extends RealtimeEventType> = T extends WsServerEvent['type']
  ? Extract<WsServerEvent, { type: T }>['data']
  : Record<string, never>

type AnyHandler = (data: unknown) => void

export const useRealtimeStore = defineStore('realtime', () => {
  const status = ref<'idle' | 'connecting' | 'open' | 'closed'>('idle')
  const unreadTotal = ref(0)

  let socket: WebSocketLike | null = null
  let active = false
  let attempt = 0
  // 每次 disconnect 遞增；晚到的 REST 回應若世代不同就丟棄
  let generation = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let pingTimer: ReturnType<typeof setInterval> | null = null
  const handlers = new Map<string, Set<AnyHandler>>()

  /** 訂閱事件；回傳退訂函式。頁面用 onMounted 訂閱、onUnmounted 退訂。 */
  function on<T extends RealtimeEventType>(
    type: T,
    handler: (data: RealtimeData<T>) => void,
  ): () => void {
    let set = handlers.get(type)
    if (!set) {
      set = new Set()
      handlers.set(type, set)
    }
    const fn = handler as AnyHandler
    set.add(fn)
    return () => {
      handlers.get(type)?.delete(fn)
    }
  }

  function dispatch(type: string, data: unknown): void {
    handlers.get(type)?.forEach((fn) => fn(data))
  }

  function clearRetry(): void {
    if (retryTimer !== null) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  function stopPing(): void {
    if (pingTimer !== null) {
      clearInterval(pingTimer)
      pingTimer = null
    }
  }

  function startPing(ws: WebSocketLike): void {
    stopPing()
    pingTimer = setInterval(() => {
      if (socket === ws && ws.readyState === OPEN_STATE) {
        ws.send(JSON.stringify({ type: 'ping', data: {} }))
      }
    }, PING_INTERVAL_MS)
  }

  async function syncUnread(): Promise<void> {
    const gen = generation
    try {
      const out = await getUnreadCount()
      if (gen !== generation || !active) return
      unreadTotal.value = out.total
    } catch {
      // 忽略：下次 hello 或 unread.update 會再同步
    }
  }

  function handleMessage(raw: string, ws: WebSocketLike): void {
    if (socket !== ws) return
    let msg: WsServerEvent
    try {
      msg = JSON.parse(raw) as WsServerEvent
    } catch {
      return
    }
    switch (msg.type) {
      case 'hello':
        attempt = 0
        void syncUnread()
        dispatch('resync', {})
        break
      case 'unread.update':
        unreadTotal.value = msg.data.total
        break
      default:
        break
    }
    dispatch(msg.type, msg.data)
  }

  /** 拆掉目前連線的事件處理，避免舊連線的 onclose 觸發重連。 */
  function detachSocket(): void {
    const ws = socket
    socket = null
    stopPing()
    if (ws) {
      ws.onopen = null
      ws.onmessage = null
      ws.onclose = null
      ws.onerror = null
      ws.close(1000)
    }
  }

  function scheduleReconnect(): void {
    clearRetry()
    const delay = backoffDelay(attempt)
    attempt += 1
    retryTimer = setTimeout(() => {
      retryTimer = null
      if (active) openSocket()
    }, delay)
  }

  function openSocket(): void {
    const token = useAuthStore().token
    if (!token) {
      active = false
      return
    }
    detachSocket()
    status.value = 'connecting'
    const ws = createSocket(`${import.meta.env.VITE_WS_URL ?? ''}?token=${token}`)
    socket = ws

    ws.onopen = () => {
      if (socket !== ws) return
      status.value = 'open'
      startPing(ws)
    }
    ws.onmessage = (ev) => handleMessage(ev.data, ws)
    ws.onerror = () => {
      // 錯誤之後瀏覽器一定會接 close，重連在 onclose 處理
    }
    ws.onclose = (ev) => {
      if (socket !== ws) return
      socket = null
      stopPing()
      status.value = 'closed'
      if (ev.code === CLOSE_UNAUTHORIZED) {
        // token 無效：不重連，交給 auth store 登出
        active = false
        clearRetry()
        unreadTotal.value = 0
        void useAuthStore().logout()
        return
      }
      if (active) scheduleReconnect()
    }
  }

  /** 登入後（或 App 啟動且有 token）呼叫。 */
  function connect(): void {
    if (active && socket) return
    active = true
    clearRetry()
    openSocket()
  }

  /** 登出時呼叫：關閉連線、停止重連。 */
  function disconnect(): void {
    active = false
    generation += 1
    clearRetry()
    detachSocket()
    status.value = 'idle'
    unreadTotal.value = 0
  }

  return { status, unreadTotal, on, connect, disconnect }
})
