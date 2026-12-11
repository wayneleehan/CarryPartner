// Realtime Broadcast → WebSocketLike 轉接（backend plan §1.5）。stores/realtime.ts 不需修改。
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { WebSocketLike } from '../socket'
import { ApiError } from '../errors'
import { getSupabase } from './client'
import { callRpc } from './rpc'

const CONNECTING = 0
const OPEN = 1
const CLOSED = 3
const CLOSE_NORMAL = 1000
const CLOSE_ABNORMAL = 1006
const CLOSE_UNAUTHORIZED = 4401

export class SupabaseSocket implements WebSocketLike {
  readyState = CONNECTING
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: { code: number }) => void) | null = null
  onerror: (() => void) | null = null

  private channel: RealtimeChannel | null = null

  // url 只為了符合 WebSocketLike 的建構慣例；身分一律取自 supabase session。
  constructor(readonly url: string) {
    void this.connect()
  }

  private async connect(): Promise<void> {
    try {
      const supabase = getSupabase()
      const { data } = await supabase.auth.getSession()
      if (this.readyState === CLOSED) return
      const token = data.session?.access_token
      if (!token) return this.finish(CLOSE_UNAUTHORIZED)
      await supabase.realtime.setAuth(token)
      const me = await callRpc<{ id: number }>('api_fetch_me')
      if (this.readyState === CLOSED) return

      const channel = supabase.channel(`user:${me.id}`, { config: { private: true } })
      this.channel = channel
      channel
        .on('broadcast', { event: '*' }, ({ event, payload }) =>
          this.emit({ type: event, data: payload }),
        )
        .subscribe((status) => {
          if (this.readyState === CLOSED) return
          if (status === 'SUBSCRIBED') {
            this.readyState = OPEN
            this.onopen?.()
            this.emit({ type: 'hello', data: { user_id: me.id } })
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            this.finish(CLOSE_ABNORMAL)
          }
        })
    } catch (e) {
      this.finish(e instanceof ApiError && e.status === 401 ? CLOSE_UNAUTHORIZED : CLOSE_ABNORMAL)
    }
  }

  private emit(frame: { type: string; data: unknown }): void {
    if (this.readyState !== OPEN) return
    this.onmessage?.({ data: JSON.stringify(frame) })
  }

  private finish(code: number): void {
    if (this.readyState === CLOSED) return
    this.readyState = CLOSED
    const channel = this.channel
    this.channel = null
    if (channel) {
      // 不 await；移除失敗不影響關閉流程
      void getSupabase().removeChannel(channel).catch(() => {})
    }
    this.onclose?.({ code })
  }

  send(data: string): void {
    if (this.readyState !== OPEN) return
    try {
      if ((JSON.parse(data) as { type?: string }).type === 'ping') this.emit({ type: 'pong', data: {} })
    } catch {
      // 非 JSON 的訊息忽略
    }
  }

  close(_code?: number): void {
    this.finish(CLOSE_NORMAL)
  }
}
