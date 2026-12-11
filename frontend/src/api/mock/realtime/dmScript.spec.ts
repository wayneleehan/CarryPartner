import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WsServerEvent } from '@/api/types'
import { emitConnect, resetBus, subscribe } from '../bus'
import { getDb, nextId } from '../db'
import { nowStr } from '../clock'
import { U } from '../ids'
import type { ConnectionRow } from '../schema'
import { useMockSession } from '../testing'
import { replyPoolFor, resetDmScriptForTest, scheduleReply, startAmbientDm } from './dmScript'

function collect(userId: number): WsServerEvent[] {
  const events: WsServerEvent[] = []
  subscribe(userId, (ev) => events.push(ev))
  return events
}

function countFrom(senderId: number, receiverId: number): number {
  return getDb().messages.filter((m) => m.sender_id === senderId && m.receiver_id === receiverId).length
}

describe('dmScript', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetBus()
    resetDmScriptForTest()
    useMockSession()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  describe('scheduleReply', () => {
    it('replies from a connected peer within 3 seconds and publishes to both sides', () => {
      const demoEvents = collect(U.demo)
      const yukiEvents = collect(U.yuki)
      const before = countFrom(U.yuki, U.demo)

      scheduleReply(U.yuki, U.demo)
      vi.advanceTimersByTime(0)
      expect(countFrom(U.yuki, U.demo)).toBe(before)

      // 回覆最晚 3 秒；publish 的 0ms 計時器在 tick 中會排到 +1ms，所以多推 10ms
      vi.advanceTimersByTime(3010)
      expect(countFrom(U.yuki, U.demo)).toBe(before + 1)

      vi.advanceTimersByTime(0)
      const reply = getDb().messages.at(-1)!
      expect(reply).toMatchObject({ sender_id: U.yuki, receiver_id: U.demo, read_at: null })
      expect(demoEvents).toContainEqual({
        type: 'dm.new',
        data: { message: expect.objectContaining({ id: reply.id, body: reply.body }) },
      })
      expect(yukiEvents.some((e) => e.type === 'dm.new')).toBe(true)
      expect(demoEvents).toContainEqual({ type: 'unread.update', data: { total: expect.any(Number) } })
    })

    it('uses the persona pool and rotates through it by how many messages the peer already sent', () => {
      const pool = replyPoolFor(U.yuki)
      const before = countFrom(U.yuki, U.demo)
      scheduleReply(U.yuki, U.demo)
      vi.advanceTimersByTime(3010)
      const reply = getDb().messages.at(-1)!
      expect(reply.body).toBe(pool[before % pool.length])
    })

    it('uses the generic pool for peers without a persona pool', () => {
      const db = getDb()
      const link: ConnectionRow = {
        id: nextId('connections', db),
        user_a_id: U.demo,
        user_b_id: U.kevin,
        purpose: 'skill',
        invitation_id: null,
        created_at: nowStr(),
      }
      db.connections.push(link)

      scheduleReply(U.kevin, U.demo)
      vi.advanceTimersByTime(3010)
      const reply = getDb().messages.at(-1)!
      expect(reply.sender_id).toBe(U.kevin)
      expect(replyPoolFor(U.kevin)).toContain(reply.body)
      expect(replyPoolFor(U.kevin)).not.toBe(replyPoolFor(U.yuki))
    })

    it('does not reply to a user who is not connected (柏宇)', () => {
      const before = countFrom(U.boyu, U.demo)
      scheduleReply(U.boyu, U.demo)
      vi.advanceTimersByTime(5000)
      expect(countFrom(U.boyu, U.demo)).toBe(before)
    })

    it('does not reply to a user blocked by me (浩宇)', () => {
      const before = countFrom(U.haoyu, U.demo)
      scheduleReply(U.haoyu, U.demo)
      vi.advanceTimersByTime(5000)
      expect(countFrom(U.haoyu, U.demo)).toBe(before)
    })

    it('drops a scheduled reply if the block happens before it fires', () => {
      const db = getDb()
      const before = countFrom(U.yuki, U.demo)
      scheduleReply(U.yuki, U.demo)
      db.blocks.push({ id: nextId('blocks', db), blocker_id: U.demo, blocked_id: U.yuki, created_at: nowStr() })
      vi.advanceTimersByTime(5000)
      expect(countFrom(U.yuki, U.demo)).toBe(before)
    })
  })

  describe('startAmbientDm', () => {
    it('has Mia send one message to the user after 12 seconds', () => {
      const demoEvents = collect(U.demo)
      const before = countFrom(U.mia, U.demo)

      startAmbientDm(U.demo)
      vi.advanceTimersByTime(11_999)
      expect(countFrom(U.mia, U.demo)).toBe(before)

      // 1ms 讓 12 秒的計時器觸發；之後 publish 的 0ms 計時器在 tick 中會被排到 +1ms，所以再推 1ms 讓它送出
      vi.advanceTimersByTime(2)
      expect(countFrom(U.mia, U.demo)).toBe(before + 1)

      const msg = getDb().messages.at(-1)!
      expect(msg.sender_id).toBe(U.mia)
      expect(demoEvents).toContainEqual({
        type: 'dm.new',
        data: { message: expect.objectContaining({ id: msg.id, sender_id: U.mia }) },
      })
    })

    it('only triggers once per page load', () => {
      const before = countFrom(U.mia, U.demo)
      startAmbientDm(U.demo)
      startAmbientDm(U.demo)
      vi.advanceTimersByTime(30_000)
      expect(countFrom(U.mia, U.demo)).toBe(before + 1)
    })

    it('can be triggered again after resetDmScriptForTest', () => {
      const before = countFrom(U.mia, U.demo)
      startAmbientDm(U.demo)
      vi.advanceTimersByTime(12_000)
      resetDmScriptForTest()
      startAmbientDm(U.demo)
      vi.advanceTimersByTime(12_000)
      expect(countFrom(U.mia, U.demo)).toBe(before + 2)
    })

    it('does not send when Mia and the user are no longer able to message (demo blocked Mia)', () => {
      const db = getDb()
      const before = countFrom(U.mia, U.demo)
      startAmbientDm(U.demo)
      db.blocks.push({ id: nextId('blocks', db), blocker_id: U.demo, blocked_id: U.mia, created_at: nowStr() })
      vi.advanceTimersByTime(15_000)
      expect(countFrom(U.mia, U.demo)).toBe(before)
    })
  })

  it('does not spend the once-per-load slot when delivery is not possible yet', () => {
    const db = getDb()
    const before = countFrom(U.mia, U.kevin)
    startAmbientDm(U.kevin)
    vi.advanceTimersByTime(12_010)
    expect(countFrom(U.mia, U.kevin)).toBe(before)

    db.connections.push({
      id: nextId('connections', db),
      user_a_id: Math.min(U.kevin, U.mia),
      user_b_id: Math.max(U.kevin, U.mia),
      purpose: 'skill',
      invitation_id: null,
      created_at: nowStr(),
    })
    startAmbientDm(U.kevin)
    vi.advanceTimersByTime(12_010)
    expect(countFrom(U.mia, U.kevin)).toBe(before + 1)

    startAmbientDm(U.kevin)
    vi.advanceTimersByTime(12_010)
    expect(countFrom(U.mia, U.kevin)).toBe(before + 1)
  })

  describe('registration on connect', () => {
    it('does not register ambient events in test mode', () => {
      const before = countFrom(U.mia, U.demo)
      emitConnect(U.demo)
      vi.advanceTimersByTime(20_000)
      expect(countFrom(U.mia, U.demo)).toBe(before)
    })

    it('registers startAmbientDm via bus.onConnect outside test mode', async () => {
      vi.stubEnv('MODE', 'development')
      vi.resetModules()
      // 重新載入整個模組圖，讓 bus、db 與 dmScript 共用同一組實例
      const bus = await import('../bus')
      await import('./dmScript')
      const events: WsServerEvent[] = []
      bus.subscribe(U.demo, (ev) => events.push(ev))

      bus.emitConnect(U.demo)
      // 12 秒計時器＋publish 的 0ms 計時器（tick 中會被排到 +1ms）
      vi.advanceTimersByTime(12_002)
      expect(events.some((e) => e.type === 'dm.new')).toBe(true)
    })
  })
})
