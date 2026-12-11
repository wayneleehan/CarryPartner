import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setToken } from '@/api/token'
import type { WsServerEvent } from '@/api/types'
import { resetBus, subscribe } from '../bus'
import { getDb } from '../db'
import { U } from '../ids'
import { resetDmScriptForTest, replyPoolFor } from '../realtime/dmScript'
import { useMockSession } from '../testing'
import { messagesMock } from './messages'

function collect(userId: number): WsServerEvent[] {
  const events: WsServerEvent[] = []
  subscribe(userId, (ev) => events.push(ev))
  return events
}

describe('messagesMock', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetBus()
    resetDmScriptForTest()
    useMockSession()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  describe('listConversations / getUnreadCount / markRead', () => {
    it('lists demo conversations with can_send and unread counts', async () => {
      const list = await messagesMock.listConversations()
      const peerIds = list.map((c) => c.peer.id)
      expect(peerIds).toEqual(expect.arrayContaining([U.yuki, U.azhe, U.mia, U.haoyu]))

      const yuki = list.find((c) => c.peer.id === U.yuki)
      expect(yuki?.can_send).toBe(true)
      expect(yuki?.unread_count).toBe(2)

      const mia = list.find((c) => c.peer.id === U.mia)
      expect(mia?.unread_count).toBe(1)

      const haoyu = list.find((c) => c.peer.id === U.haoyu)
      expect(haoyu?.can_send).toBe(false)

      const times = list.map((c) => c.last_message.created_at)
      expect([...times].sort().reverse()).toEqual(times)
    })

    it('returns total unread across all peers', async () => {
      expect(await messagesMock.getUnreadCount()).toEqual({ total: 3 })
    })

    it('markRead(2) leaves only Mia unread and publishes unread.update to me', async () => {
      const events = collect(U.demo)
      const out = await messagesMock.markRead(U.yuki)
      expect(out).toEqual({ total: 1 })

      const list = await messagesMock.listConversations()
      expect(list.find((c) => c.peer.id === U.yuki)?.unread_count).toBe(0)
      expect(list.find((c) => c.peer.id === U.mia)?.unread_count).toBe(1)

      vi.advanceTimersByTime(0)
      expect(events).toContainEqual({ type: 'unread.update', data: { total: 1 } })
    })
  })

  describe('listMessages', () => {
    it('returns the thread in ascending id order', async () => {
      const page = await messagesMock.listMessages(U.yuki, { limit: 100 })
      expect(page.has_more).toBe(false)
      expect(page.items.length).toBeGreaterThan(0)
      const ids = page.items.map((m) => m.id)
      expect([...ids].sort((a, b) => a - b)).toEqual(ids)
      for (const m of page.items) {
        const pair = [m.sender_id, m.receiver_id].sort((a, b) => a - b)
        expect(pair).toEqual([U.demo, U.yuki])
      }
    })

    it('pages backwards with before_id and limit', async () => {
      const all = await messagesMock.listMessages(U.yuki, { limit: 100 })
      const first = await messagesMock.listMessages(U.yuki, { limit: 3 })
      expect(first.items).toHaveLength(3)
      expect(first.has_more).toBe(all.items.length > 3)
      expect(first.items.map((m) => m.id)).toEqual(all.items.slice(-3).map((m) => m.id))

      const older = await messagesMock.listMessages(U.yuki, { before_id: first.items[0].id, limit: 3 })
      expect(older.items.map((m) => m.id)).toEqual(all.items.slice(-6, -3).map((m) => m.id))
    })

    it('returns 404 user_not_found for an unknown peer', async () => {
      await expect(messagesMock.listMessages(999)).rejects.toMatchObject({
        status: 404,
        code: 'user_not_found',
      })
    })
  })

  describe('sendMessage', () => {
    it('stores a trimmed message and publishes dm.new to both sides and unread.update to the peer', async () => {
      const demoEvents = collect(U.demo)
      const yukiEvents = collect(U.yuki)

      const sent = await messagesMock.sendMessage(U.yuki, { body: '  你好，明天見  ' })
      expect(sent).toMatchObject({
        sender_id: U.demo,
        receiver_id: U.yuki,
        body: '你好，明天見',
        read_at: null,
      })
      expect(getDb().messages.some((m) => m.id === sent.id)).toBe(true)

      vi.advanceTimersByTime(0)
      const demoDm = demoEvents.find((e) => e.type === 'dm.new')
      const yukiDm = yukiEvents.find((e) => e.type === 'dm.new')
      expect(demoDm).toEqual({ type: 'dm.new', data: { message: sent } })
      expect(yukiDm).toEqual({ type: 'dm.new', data: { message: sent } })
      expect(yukiEvents.some((e) => e.type === 'unread.update')).toBe(true)
      expect(demoEvents.some((e) => e.type === 'unread.update')).toBe(false)
    })

    it('publishes only after the message is written to the db', async () => {
      let seenInDb: boolean | null = null
      subscribe(U.yuki, (ev) => {
        if (ev.type === 'dm.new') {
          seenInDb = getDb().messages.some((m) => m.id === ev.data.message.id)
        }
      })
      await messagesMock.sendMessage(U.yuki, { body: '測試' })
      vi.advanceTimersByTime(0)
      expect(seenInDb).toBe(true)
    })

    it('gets a scripted reply from Yuki 1.5–3 seconds later', async () => {
      const demoEvents = collect(U.demo)
      await messagesMock.sendMessage(U.yuki, { body: '我們來練日文吧' })

      vi.advanceTimersByTime(0)
      const beforeReply = demoEvents.filter((e) => e.type === 'dm.new').length

      // 回覆最晚 3 秒；publish 的 0ms 計時器在 tick 中會排到 +1ms，所以多推 10ms
      vi.advanceTimersByTime(3010)
      const page = await messagesMock.listMessages(U.yuki, { limit: 1 })
      const reply = page.items[0]
      expect(reply.sender_id).toBe(U.yuki)
      expect(reply.receiver_id).toBe(U.demo)
      expect(replyPoolFor(U.yuki)).toContain(reply.body)

      vi.advanceTimersByTime(0)
      const dmEvents = demoEvents.filter((e) => e.type === 'dm.new')
      expect(dmEvents.length).toBe(beforeReply + 1)
      expect(dmEvents.at(-1)).toEqual({ type: 'dm.new', data: { message: reply } })
    })

    it('returns 403 blocked for a user I have blocked (浩宇) and never schedules a reply', async () => {
      const countBefore = getDb().messages.length
      await expect(messagesMock.sendMessage(U.haoyu, { body: '嗨' })).rejects.toMatchObject({
        status: 403,
        code: 'blocked',
      })
      vi.advanceTimersByTime(5000)
      expect(getDb().messages.length).toBe(countBefore)
    })

    it('returns 403 not_connected with the spec detail for an unconnected user (柏宇)', async () => {
      await expect(messagesMock.sendMessage(U.boyu, { body: '嗨' })).rejects.toMatchObject({
        status: 403,
        code: 'not_connected',
        detail: '建立連結後才能私訊',
      })
    })

    it('rejects empty or over-2000-character bodies with 422 validation_error', async () => {
      await expect(messagesMock.sendMessage(U.yuki, { body: '   ' })).rejects.toMatchObject({
        status: 422,
        code: 'validation_error',
      })
      await expect(messagesMock.sendMessage(U.yuki, { body: 'a'.repeat(2001) })).rejects.toMatchObject({
        status: 422,
        code: 'validation_error',
      })
      await expect(messagesMock.sendMessage(U.yuki, { body: 'a'.repeat(2000) })).resolves.toMatchObject({
        body: 'a'.repeat(2000),
      })
    })

    it('requires login', async () => {
      setToken(null)
      await expect(messagesMock.listConversations()).rejects.toMatchObject({
        status: 401,
        code: 'unauthorized',
      })
    })
  })
})
