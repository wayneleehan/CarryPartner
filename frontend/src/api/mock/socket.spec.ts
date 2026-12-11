import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { WsServerEvent } from '@/api/types'
import { publish, resetBus } from './bus'
import { mockToken } from './context'
import { getDb, resetMockDb } from './db'
import { MockSocket } from './socket'
import type { UserRow } from './schema'

const tick = () => new Promise((r) => setTimeout(r, 5))

function userRow(id: number): UserRow {
  return {
    id,
    username: `user${id}`,
    email: `user${id}@example.com`,
    password: 'demo1234',
    nickname: `U${id}`,
    avatar_url: null,
    school: '',
    department: '',
    grade: '',
    bio: '',
    collab_modes: [],
    time_slots: [],
    is_active: true,
    created_at: '2026-12-01T00:00:00',
    updated_at: '2026-12-01T00:00:00',
  }
}

function connect(token: string | null) {
  const url = token === null ? '?' : `?token=${token}`
  const sock = new MockSocket(url)
  const messages: WsServerEvent[] = []
  const closes: number[] = []
  sock.onmessage = (ev) => messages.push(JSON.parse(ev.data) as WsServerEvent)
  sock.onclose = (ev) => closes.push(ev.code)
  return { sock, messages, closes }
}

describe('MockSocket', () => {
  beforeEach(() => {
    resetMockDb()
    const db = getDb()
    db.users = [userRow(1), userRow(2)]
  })

  afterEach(() => {
    resetBus()
  })

  it('同一使用者的兩個 socket 各自收到獨立的複本', async () => {
    const a = connect(mockToken(1))
    const b = connect(mockToken(1))
    await tick()
    publish([1], { type: 'unread.update', data: { total: 5 } })
    await tick()
    const ea = a.messages[a.messages.length - 1] as { type: string; data: { total: number } }
    const eb = b.messages[b.messages.length - 1] as { type: string; data: { total: number } }
    expect(ea).toEqual({ type: 'unread.update', data: { total: 5 } })
    expect(eb).toEqual(ea)
    expect(ea).not.toBe(eb)
    ea.data.total = 99
    expect(eb.data.total).toBe(5)
    a.sock.close()
    b.sock.close()
  })

  it('壞 token → onclose code 4401', async () => {
    const { sock, closes } = connect('mock:999')
    await tick()
    expect(closes).toEqual([4401])
    expect(sock.readyState).toBe(3)
  })

  it('沒有 token → onclose code 4401', async () => {
    const { closes } = connect(null)
    await tick()
    expect(closes).toEqual([4401])
  })

  it('好 token → 收到 hello 且 user_id 正確', async () => {
    const { sock, messages } = connect(mockToken(1))
    await tick()
    expect(sock.readyState).toBe(1)
    expect(messages[0]).toEqual({ type: 'hello', data: { user_id: 1 } })
    sock.close()
  })

  it('送 ping 收到 pong；未知型別收到 error', async () => {
    const { sock, messages } = connect(mockToken(1))
    await tick()
    sock.send(JSON.stringify({ type: 'ping', data: {} }))
    sock.send(JSON.stringify({ type: 'nope', data: {} }))
    expect(messages.slice(1)).toEqual([
      { type: 'pong', data: {} },
      { type: 'error', data: { code: 'unknown_type', detail: '不支援的訊息類型' } },
    ])
    sock.close()
  })

  it('publish 只送到該使用者', async () => {
    const a = connect(mockToken(1))
    const b = connect(mockToken(2))
    await tick()
    const ev: WsServerEvent = { type: 'unread.update', data: { total: 3 } }
    publish([2], ev)
    await tick()
    expect(a.messages.filter((m) => m.type === 'unread.update')).toHaveLength(0)
    expect(b.messages.filter((m) => m.type === 'unread.update')).toEqual([ev])
    a.sock.close()
    b.sock.close()
  })

  it('close() 後不再收到推播，並送出 code 1000', async () => {
    const { sock, messages, closes } = connect(mockToken(1))
    await tick()
    sock.close()
    const countBefore = messages.length
    publish([1], { type: 'unread.update', data: { total: 1 } })
    await tick()
    expect(messages.length).toBe(countBefore)
    expect(closes).toEqual([1000])
  })
})
