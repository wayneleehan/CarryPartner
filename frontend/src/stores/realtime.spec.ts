import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { backoffDelay, useRealtimeStore } from './realtime'
import { useAuthStore } from './auth'

vi.mock('@/router', () => ({
  default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() },
}))
vi.mock('@/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
  changePassword: vi.fn(),
}))
vi.mock('@/api/messages', () => ({
  getUnreadCount: vi.fn(async () => ({ total: 5 })),
}))

// 測試環境設定 VITE_USE_MOCK='false'，createSocket 會使用 globalThis.WebSocket
class FakeSocket {
  static instances: FakeSocket[] = []
  readyState = 0
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  closedWith: number[] = []

  constructor(readonly url: string) {
    FakeSocket.instances.push(this)
  }

  send(data: string): void {
    this.sent.push(data)
  }

  close(code?: number): void {
    this.closedWith.push(code ?? 1000)
  }
}

function lastSocket(): FakeSocket {
  const ws = FakeSocket.instances[FakeSocket.instances.length - 1]
  if (!ws) throw new Error('no socket created')
  return ws
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeSocket.instances = []
  vi.stubGlobal('WebSocket', FakeSocket)
  localStorage.setItem('cp_token', 'tok-1')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('backoffDelay', () => {
  it('grows exponentially from 1 second and is capped at 30000', () => {
    const noJitter = () => 0
    expect(backoffDelay(0, noJitter)).toBe(1000)
    expect(backoffDelay(1, noJitter)).toBe(2000)
    expect(backoffDelay(2, noJitter)).toBe(4000)
    expect(backoffDelay(4, noJitter)).toBe(16000)
    expect(backoffDelay(5, noJitter)).toBe(30000)
    expect(backoffDelay(20, noJitter)).toBe(30000)
  })

  it('adds at most 500ms of jitter and never exceeds 30000', () => {
    expect(backoffDelay(0, () => 0.999)).toBe(1499)
    expect(backoffDelay(10, () => 0.999)).toBe(30000)
  })
})

describe('realtime store', () => {
  it('connects with the token and dispatches unread.update into unreadTotal', () => {
    const realtime = useRealtimeStore()
    realtime.connect()

    const ws = lastSocket()
    expect(ws.url).toBe('?token=tok-1')
    ws.onopen?.()
    expect(realtime.status).toBe('open')

    ws.onmessage?.({ data: JSON.stringify({ type: 'unread.update', data: { total: 3 } }) })
    expect(realtime.unreadTotal).toBe(3)
  })

  it('syncs unread count and emits resync on hello', async () => {
    const realtime = useRealtimeStore()
    const resync = vi.fn()
    realtime.on('resync', resync)
    realtime.connect()

    lastSocket().onmessage?.({ data: JSON.stringify({ type: 'hello', data: { user_id: 1 } }) })
    await vi.runAllTimersAsync()

    expect(resync).toHaveBeenCalledTimes(1)
    expect(realtime.unreadTotal).toBe(5)
  })

  it('does not reconnect after close 4401 and logs out', () => {
    const realtime = useRealtimeStore()
    const auth = useAuthStore()
    const logout = vi.spyOn(auth, 'logout').mockResolvedValue()
    realtime.connect()

    lastSocket().onclose?.({ code: 4401 })
    expect(logout).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.instances).toHaveLength(1)
  })

  it('reconnects after an ordinary close, and stops after disconnect', () => {
    const realtime = useRealtimeStore()
    realtime.connect()

    lastSocket().onclose?.({ code: 1006 })
    vi.advanceTimersByTime(1500)
    expect(FakeSocket.instances).toHaveLength(2)

    realtime.disconnect()
    lastSocket().onclose?.({ code: 1006 })
    vi.advanceTimersByTime(60_000)
    expect(FakeSocket.instances).toHaveLength(2)
  })

  it('sends a ping every 25 seconds while open', () => {
    const realtime = useRealtimeStore()
    realtime.connect()
    const ws = lastSocket()
    ws.readyState = 1
    ws.onopen?.()

    vi.advanceTimersByTime(25_000)
    expect(ws.sent).toEqual([JSON.stringify({ type: 'ping', data: {} })])
    realtime.disconnect()
  })

  it('resets the backoff after hello', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const realtime = useRealtimeStore()
    realtime.connect()

    // 第一次斷線：退避 1000ms，接著連上但沒有 hello 時再斷線會變成 2000ms
    lastSocket().onclose?.({ code: 1006 })
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.instances).toHaveLength(2)

    // 收到 hello 後 attempt 歸零：下一次斷線又是 1000ms
    lastSocket().onmessage?.({ data: JSON.stringify({ type: 'hello', data: { user_id: 1 } }) })
    lastSocket().onclose?.({ code: 1006 })
    vi.advanceTimersByTime(1000)
    expect(FakeSocket.instances).toHaveLength(3)
    realtime.disconnect()
  })

  it('does not open a duplicate socket on repeated connect()', () => {
    const realtime = useRealtimeStore()
    realtime.connect()
    realtime.connect()
    expect(FakeSocket.instances).toHaveLength(1)
    realtime.disconnect()
  })

  it('discards an unread count that lands after disconnect', async () => {
    const { getUnreadCount } = await import('@/api/messages')
    let resolve: (v: { total: number }) => void = () => {}
    vi.mocked(getUnreadCount).mockImplementationOnce(
      () => new Promise((r) => { resolve = r }),
    )
    const realtime = useRealtimeStore()
    realtime.connect()
    lastSocket().onmessage?.({ data: JSON.stringify({ type: 'hello', data: { user_id: 1 } }) })
    realtime.disconnect()
    resolve({ total: 9 })
    await Promise.resolve()
    expect(realtime.unreadTotal).toBe(0)
  })
})
