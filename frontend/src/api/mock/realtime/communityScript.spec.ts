import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMockSession } from '../testing'
import { getDb, nextId } from '../db'
import { emitConnect, resetBus, subscribe } from '../bus'
import { nowStr } from '../clock'
import { C, U } from '../ids'
import { resetCommunityScriptForTest, scheduleCommunityReply, startAmbientCommunity } from './communityScript'

beforeEach(() => {
  vi.useFakeTimers()
  resetCommunityScriptForTest()
  useMockSession()
})

afterEach(() => {
  resetBus()
  vi.useRealTimers()
})

describe('scheduleCommunityReply', () => {
  it('2–4 秒後由另一位社群成員回一則，並推播給所有成員', () => {
    const before = getDb().community_messages.length
    const received: string[] = []
    const unsub = subscribe(U.jiahao, (ev) => {
      if (ev.type === 'community.message') received.push(ev.data.message.sender.nickname)
    })

    scheduleCommunityReply(C.python, U.demo)
    vi.advanceTimersByTime(1999)
    expect(getDb().community_messages.length).toBe(before)

    vi.advanceTimersByTime(2001 + 10)
    const rows = getDb().community_messages.slice(before)
    expect(rows.length).toBe(1)
    expect(rows[0].community_id).toBe(C.python)
    expect(rows[0].sender_id).not.toBe(U.demo)
    expect(received.length).toBe(1)
    unsub()
  })

  it('不會由發言者本人回覆', () => {
    const before = getDb().community_messages.length
    scheduleCommunityReply(C.python, U.demo)
    vi.advanceTimersByTime(4100)
    const rows = getDb().community_messages.slice(before)
    expect(rows.every((r) => r.sender_id !== U.demo)).toBe(true)
  })
})

describe('startAmbientCommunity', () => {
  it('使用者是社群 1 成員時，25 秒後有另一位成員發言', () => {
    const before = getDb().community_messages.length
    startAmbientCommunity(U.demo)
    vi.advanceTimersByTime(24900)
    expect(getDb().community_messages.length).toBe(before)
    vi.advanceTimersByTime(200)
    const rows = getDb().community_messages.slice(before)
    expect(rows.length).toBe(1)
    expect(rows[0].community_id).toBe(C.python)
    expect(rows[0].sender_id).not.toBe(U.demo)
  })

  it('使用者不是社群 1 成員時不寫入訊息', () => {
    const before = getDb().community_messages.length
    // 使用者 25 Haoyu 不在社群 1 名單（spec §13.4 名冊）
    const isMember = getDb().community_members.some((m) => m.community_id === C.python && m.user_id === U.haoyu)
    expect(isMember).toBe(false)
    startAmbientCommunity(U.haoyu)
    vi.advanceTimersByTime(30000)
    expect(getDb().community_messages.length).toBe(before)
  })

  it('每次頁面載入每位使用者只觸發一次', () => {
    const before = getDb().community_messages.length
    startAmbientCommunity(U.demo)
    startAmbientCommunity(U.demo)
    vi.advanceTimersByTime(30000)
    expect(getDb().community_messages.length).toBe(before + 1)
    startAmbientCommunity(U.demo)
    vi.advanceTimersByTime(30000)
    expect(getDb().community_messages.length).toBe(before + 1)
  })

  it('未送出時（非成員）不標記，之後加入社群再觸發仍會發言', () => {
    const db = getDb()
    const before = db.community_messages.length
    startAmbientCommunity(U.haoyu)
    vi.advanceTimersByTime(25_000)
    expect(db.community_messages.length).toBe(before)

    db.community_members.push({
      id: nextId('community_members', db),
      community_id: C.python,
      user_id: U.haoyu,
      role: 'member',
      joined_at: nowStr(),
    })
    startAmbientCommunity(U.haoyu)
    vi.advanceTimersByTime(25_000)
    expect(db.community_messages.length).toBe(before + 1)
  })
})

describe('test 模式不自動註冊環境事件', () => {
  it('emitConnect 不會觸發環境發言', () => {
    const before = getDb().community_messages.length
    emitConnect(U.demo)
    vi.advanceTimersByTime(30000)
    expect(getDb().community_messages.length).toBe(before)
  })
})
