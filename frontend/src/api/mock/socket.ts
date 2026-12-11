// Mock WebSocket（spec §12.9.5、§8.3）。實作 WebSocketLike，行為對齊後端 /ws。
import type { WebSocketLike } from '@/api/socket'
import type { WsClientEvent, WsServerEvent } from '@/api/types'
import { emitConnect, subscribe } from './bus'
import { parseMockToken } from './context'
import { getDb } from './db'

const CLOSE_UNAUTHORIZED = 4401
const CLOSE_NORMAL = 1000
const READY_OPEN = 1
const READY_CLOSED = 3

export class MockSocket implements WebSocketLike {
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: { code: number }) => void) | null = null
  onerror: (() => void) | null = null

  private unsubscribe: (() => void) | null = null

  constructor(readonly url: string) {
    // 非同步開啟，與真實 WebSocket 一致
    setTimeout(() => this.open(), 0)
  }

  private open(): void {
    if (this.readyState !== 0) return // 在開啟前已被 close()
    const token = new URL(this.url, 'http://mock.local').searchParams.get('token')
    const userId = parseMockToken(token)
    const valid = userId !== null && getDb().users.some((u) => u.id === userId && u.is_active)
    if (userId === null || !valid) {
      this.readyState = READY_CLOSED
      this.onclose?.({ code: CLOSE_UNAUTHORIZED })
      return
    }
    this.readyState = READY_OPEN
    this.onopen?.()
    this.emit({ type: 'hello', data: { user_id: userId } })
    this.unsubscribe = subscribe(userId, (ev) => this.emit(ev))
    emitConnect(userId)
  }

  private emit(ev: WsServerEvent): void {
    if (this.readyState !== READY_OPEN) return
    this.onmessage?.({ data: JSON.stringify(ev) })
  }

  send(data: string): void {
    if (this.readyState !== READY_OPEN) return
    let msg: WsClientEvent | null = null
    try {
      msg = JSON.parse(data) as WsClientEvent
    } catch {
      msg = null
    }
    if (msg && msg.type === 'ping') {
      this.emit({ type: 'pong', data: {} })
      return
    }
    this.emit({ type: 'error', data: { code: 'unknown_type', detail: '不支援的訊息類型' } })
  }

  close(_code?: number): void {
    if (this.readyState === READY_CLOSED) return
    this.readyState = READY_CLOSED
    this.unsubscribe?.()
    this.unsubscribe = null
    this.onclose?.({ code: CLOSE_NORMAL })
  }
}
