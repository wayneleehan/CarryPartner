import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../errors'
import { setSupabaseForTests } from './client'
import { callRpc } from './rpc'
import { SupabaseSocket } from './socket'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

type StatusCb = (status: string) => void
type BroadcastCb = (msg: { event: string; payload: unknown }) => void

function makeChannel() {
  const ch = {
    broadcastCb: null as BroadcastCb | null,
    statusCb: null as StatusCb | null,
    on: vi.fn((_type: string, _filter: unknown, cb: BroadcastCb) => {
      ch.broadcastCb = cb
      return ch
    }),
    subscribe: vi.fn((cb: StatusCb) => {
      ch.statusCb = cb
      return ch
    }),
  }
  return ch
}

let channel: ReturnType<typeof makeChannel>
const getSession = vi.fn()
const setAuth = vi.fn()
const removeChannel = vi.fn()
const channelFn = vi.fn()

async function open() {
  const ws = new SupabaseSocket('ws://ignored')
  ws.onopen = vi.fn()
  ws.onmessage = vi.fn()
  ws.onclose = vi.fn()
  await vi.waitFor(() => expect(channel.subscribe).toHaveBeenCalled())
  return ws
}

describe('SupabaseSocket', () => {
  beforeEach(() => {
    channel = makeChannel()
    getSession.mockReset().mockResolvedValue({ data: { session: { access_token: 'tok' } } })
    setAuth.mockReset().mockResolvedValue(undefined)
    removeChannel.mockReset().mockResolvedValue('ok')
    channelFn.mockReset().mockReturnValue(channel)
    vi.mocked(callRpc).mockReset().mockResolvedValue({ id: 42 })
    setSupabaseForTests({
      auth: { getSession },
      realtime: { setAuth },
      channel: channelFn,
      removeChannel,
    } as unknown as SupabaseClient)
  })

  it('authorises realtime, subscribes to the private user topic', async () => {
    await open()
    expect(setAuth).toHaveBeenCalledWith('tok')
    expect(callRpc).toHaveBeenCalledWith('api_fetch_me')
    expect(channelFn).toHaveBeenCalledWith('user:42', { config: { private: true } })
    expect(channel.on).toHaveBeenCalledWith('broadcast', { event: '*' }, expect.any(Function))
  })

  it('SUBSCRIBED fires onopen and a hello frame', async () => {
    const ws = await open()
    channel.statusCb?.('SUBSCRIBED')
    expect(ws.readyState).toBe(1)
    expect(ws.onopen).toHaveBeenCalledTimes(1)
    expect(ws.onmessage).toHaveBeenCalledWith({ data: JSON.stringify({ type: 'hello', data: { user_id: 42 } }) })
  })

  it('turns a broadcast into a protocol frame', async () => {
    const ws = await open()
    channel.statusCb?.('SUBSCRIBED')
    channel.broadcastCb?.({ event: 'unread.update', payload: { total: 3 } })
    expect(ws.onmessage).toHaveBeenLastCalledWith({
      data: JSON.stringify({ type: 'unread.update', data: { total: 3 } }),
    })
  })

  it('answers ping locally with pong', async () => {
    const ws = await open()
    channel.statusCb?.('SUBSCRIBED')
    ws.send('{"type":"ping"}')
    expect(ws.onmessage).toHaveBeenLastCalledWith({ data: JSON.stringify({ type: 'pong', data: {} }) })
  })

  it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])('%s closes with 1006', async (status) => {
    const ws = await open()
    channel.statusCb?.('SUBSCRIBED')
    channel.statusCb?.(status)
    expect(ws.onclose).toHaveBeenCalledWith({ code: 1006 })
    expect(ws.readyState).toBe(3)
  })

  it('closes with 4401 when there is no session', async () => {
    getSession.mockResolvedValue({ data: { session: null } })
    const ws = new SupabaseSocket('x')
    const onclose = vi.fn()
    ws.onclose = onclose
    await vi.waitFor(() => expect(onclose).toHaveBeenCalledWith({ code: 4401 }))
    expect(channelFn).not.toHaveBeenCalled()
  })

  it('closes with 4401 when api_fetch_me is unauthorized', async () => {
    vi.mocked(callRpc).mockRejectedValue(new ApiError(401, 'unauthorized', '請先登入'))
    const ws = new SupabaseSocket('x')
    const onclose = vi.fn()
    ws.onclose = onclose
    await vi.waitFor(() => expect(onclose).toHaveBeenCalledWith({ code: 4401 }))
  })

  it('closes with 1006 on a non-auth failure while connecting', async () => {
    vi.mocked(callRpc).mockRejectedValue(new ApiError(0, 'network_error', 'x'))
    const ws = new SupabaseSocket('x')
    const onclose = vi.fn()
    ws.onclose = onclose
    await vi.waitFor(() => expect(onclose).toHaveBeenCalledWith({ code: 1006 }))
  })

  it('close() removes the channel and is safe to call twice', async () => {
    const ws = await open()
    channel.statusCb?.('SUBSCRIBED')
    expect(() => {
      ws.close()
      ws.close()
    }).not.toThrow()
    expect(removeChannel).toHaveBeenCalledTimes(1)
    expect(ws.onclose).toHaveBeenCalledTimes(1)
  })

  it('close() while still connecting never subscribes', async () => {
    getSession.mockImplementation(() => new Promise((r) => setTimeout(() => r({ data: { session: { access_token: 't' } } }), 10)))
    const ws = new SupabaseSocket('x')
    ws.close()
    await new Promise((r) => setTimeout(r, 40))
    expect(channelFn).not.toHaveBeenCalled()
  })

  it('an error from removeChannel does not throw', async () => {
    removeChannel.mockRejectedValue(new Error('boom'))
    const ws = await open()
    expect(() => ws.close()).not.toThrow()
    await Promise.resolve()
  })
})
