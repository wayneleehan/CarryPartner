// WebSocket 工廠（spec §8.5、§12.9.5）。store 不分 mock 與否，一律呼叫 createSocket。
import { apiMode } from './mode'
import { MockSocket } from './mock/socket'
import { SupabaseSocket } from './supabase/socket'

export interface WebSocketLike {
  readyState: number
  onopen: (() => void) | null
  onmessage: ((ev: { data: string }) => void) | null
  onclose: ((ev: { code: number }) => void) | null
  onerror: (() => void) | null
  send(data: string): void
  close(code?: number): void
}

export function createSocket(url: string): WebSocketLike {
  const mode = apiMode()
  if (mode === 'mock') return new MockSocket(url)
  if (mode === 'supabase') return new SupabaseSocket(url)
  return new globalThis.WebSocket(url) as unknown as WebSocketLike
}
