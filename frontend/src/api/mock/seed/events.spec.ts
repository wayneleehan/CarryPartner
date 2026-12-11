import { describe, expect, it } from 'vitest'
import { at } from '../clock'
import { emptyDb } from '../db'
import { C, E, U } from '../ids'
import { overlaps } from '../logic/conflicts'
import { eventDerived } from '../logic/events'
import type { MockDb } from '../schema'
import { buildSeed } from './index'
import { seedEvents } from './events'

// seedEvents 讀取社群成員與連結列；這裡自行寫入最小資料（正式 seed 由 F14、F16 先寫入）。
function seeded(): MockDb {
  const db = emptyDb()
  for (const userId of [U.yuxiang, U.demo, U.youchen, U.zhihan, U.xinyu]) {
    db.community_members.push({
      id: db.community_members.length + 1,
      community_id: C.project,
      user_id: userId,
      role: userId === U.yuxiang ? 'owner' : 'member',
      joined_at: at(-20, '10:00'),
    })
  }
  const pairs: Array<[number, number]> = [
    [U.demo, U.yuki],
    [U.demo, U.azhe],
    [U.demo, U.mia],
    [U.demo, U.xiaoyun],
    [U.boyu, U.kevin],
    [U.pinyu, U.youchen],
    [U.yating, U.chengen],
    [U.chengen, U.xinyu],
  ]
  pairs.forEach(([a, b], i) => {
    db.connections.push({
      id: i + 1,
      user_a_id: Math.min(a, b),
      user_b_id: Math.max(a, b),
      purpose: 'course',
      invitation_id: null,
      created_at: at(-20, '10:00'),
    })
  })
  seedEvents(db)
  return db
}

const eventById = (db: MockDb, id: number) => db.events.find((e) => e.id === id)!
const rsvpsOf = (db: MockDb, id: number) => db.event_rsvps.filter((r) => r.event_id === id)
const goingOf = (db: MockDb, id: number) => rsvpsOf(db, id).filter((r) => r.status === 'going')

describe('seed/events', () => {
  it('建立 10 場活動，ID 與 §13.4 相符', () => {
    const db = seeded()
    expect(db.events.map((e) => e.id).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('E3 已額滿：going 恰好等於 capacity，demo 未報名', () => {
    const db = seeded()
    const e3 = eventById(db, E.badmintonDoubles)
    expect(e3.capacity).toBe(4)
    expect(goingOf(db, E.badmintonDoubles)).toHaveLength(4)
    expect(goingOf(db, E.badmintonDoubles).some((r) => r.user_id === U.demo)).toBe(false)
  })

  it('E6 是獨立活動（無社群）且報名已截止', () => {
    const db = seeded()
    const e6 = eventById(db, E.econReview)
    expect(e6.community_id).toBeNull()
    expect(e6.rsvp_deadline).toBe(at(-1, '23:59'))
    expect(e6.rsvp_deadline! < e6.start_at).toBe(true)
    expect(e6.start_at >= at(0, '00:00')).toBe(true)
  })

  it('E10 已取消', () => {
    const db = seeded()
    expect(eventById(db, E.badmintonFriendly).status).toBe('cancelled')
  })

  it('demo 的 going 為 E1、E2、E7，另外主辦 E5', () => {
    const db = seeded()
    const demoGoing = db.event_rsvps
      .filter((r) => r.user_id === U.demo && r.status === 'going')
      .map((r) => r.event_id)
      .sort((a, b) => a - b)
    expect(demoGoing).toEqual([E.pyWorkshop, E.jpCafe, E.projectBrainstorm, E.pyBasics].sort((a, b) => a - b))
    expect(eventById(db, E.projectBrainstorm).host_id).toBe(U.demo)
  })

  it('E1 going 約 9 人（含主辦人），E2 含 demo', () => {
    const db = seeded()
    expect(goingOf(db, E.pyWorkshop)).toHaveLength(9)
    expect(goingOf(db, E.jpCafe).some((r) => r.user_id === U.demo)).toBe(true)
  })

  it('私密社群活動 E5 的 RSVP 只來自社群成員', () => {
    const db = seeded()
    const memberSet = new Set(db.community_members.filter((m) => m.community_id === C.project).map((m) => m.user_id))
    const rsvps = rsvpsOf(db, E.projectBrainstorm)
    expect(rsvps.length).toBeGreaterThanOrEqual(3)
    expect(rsvps.length).toBeLessThanOrEqual(10)
    expect(rsvps.every((r) => memberSet.has(r.user_id))).toBe(true)
  })

  it('每場主辦人都是 going，且沒有重複的 RSVP', () => {
    const db = seeded()
    for (const e of db.events) {
      const mine = rsvpsOf(db, e.id).find((r) => r.user_id === e.host_id)
      expect(mine?.status).toBe('going')
    }
    const keys = db.event_rsvps.map((r) => `${r.event_id}:${r.user_id}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('時間：upcoming 6 場（含 E5 在本週之後）、過去 3 場，且 end_at > start_at', () => {
    const db = seeded()
    const today = at(0, '00:00')
    const active = db.events.filter((e) => e.status === 'active')
    expect(active.filter((e) => e.start_at >= today)).toHaveLength(6)
    expect(active.filter((e) => e.end_at < today).map((e) => e.id).sort((a, b) => a - b)).toEqual([
      E.pyBasics,
      E.photoBasics,
      E.kanaCrash,
    ])
    for (const e of db.events) expect(e.end_at > e.start_at).toBe(true)
  })

  it('每場活動都有地點或線上連結；封面只用 /demo/*.jpg', () => {
    const db = seeded()
    for (const e of db.events) {
      expect(e.location !== '' || e.online_url !== '').toBe(true)
      if (e.cover_url !== null) expect(e.cover_url).toMatch(/^\/demo\/cover-\d{2}\.jpg$/)
    }
  })

  it('demo 行事曆：C3 與 E1、E2 重疊；C4 與 E4 重疊', () => {
    const db = seeded()
    const mine = db.calendar_entries.filter((c) => c.user_id === U.demo)
    expect(mine).toHaveLength(4)
    const c3 = mine.find((c) => c.partner_id === U.yuki)!
    const c4 = mine.find((c) => c.partner_id === U.azhe)!
    const e1 = eventById(db, E.pyWorkshop)
    const e2 = eventById(db, E.jpCafe)
    const e4 = eventById(db, E.photoWalk)
    expect(overlaps(c3.start_at, c3.end_at, e1.start_at, e1.end_at)).toBe(true)
    expect(overlaps(c3.start_at, c3.end_at, e2.start_at, e2.end_at)).toBe(true)
    expect(overlaps(c4.start_at, c4.end_at, e4.start_at, e4.end_at)).toBe(true)
    for (const c of db.calendar_entries) expect(c.end_at > c.start_at).toBe(true)
  })

  it('交流紀錄：demo 相關 3 筆（X1–X3），其他使用者 5 筆（固定配對）', () => {
    const db = seeded()
    const mine = db.exchange_records.filter((x) => x.user_id === U.demo || x.partner_id === U.demo)
    expect(mine).toHaveLength(3)
    expect(db.exchange_records).toHaveLength(8)
    for (const x of db.exchange_records) {
      expect(x.happened_at <= at(0, '00:00')).toBe(true)
    }
    expect(db.exchange_records.find((x) => x.user_id === U.demo && x.partner_id === U.azhe)?.event_id).toBe(E.pyBasics)
  })

  it('E3 已額滿：eventDerived 回報 is_full 且 remaining 為 0', () => {
    const db = seeded()
    const e3 = eventById(db, E.badmintonDoubles)
    const d = eventDerived({ capacity: e3.capacity, going_count: goingOf(db, e3.id).length, status: e3.status, start_at: e3.start_at, rsvp_deadline: e3.rsvp_deadline }, at(0, '09:00'))
    expect(d.is_full).toBe(true)
    expect(d.remaining).toBe(0)
  })

  it('E6 報名已截止：eventDerived 回報 rsvp_open 為 false', () => {
    const db = seeded()
    const e6 = eventById(db, E.econReview)
    const d = eventDerived({ capacity: e6.capacity, going_count: goingOf(db, e6.id).length, status: e6.status, start_at: e6.start_at, rsvp_deadline: e6.rsvp_deadline }, at(0, '09:00'))
    expect(d.rsvp_open).toBe(false)
  })

  it('seed 字串不含「候補」', () => {
    const db = seeded()
    const blob = JSON.stringify([db.events, db.event_tags, db.event_rsvps, db.calendar_entries, db.exchange_records])
    expect(blob).not.toContain('候補')
  })

  it('完整 buildSeed：每筆交流紀錄的兩人都已連結，且晚於兩人與連結的建立時間', () => {
    const db = buildSeed()
    const userCreated = new Map(db.users.map((u) => [u.id, u.created_at]))
    for (const x of db.exchange_records) {
      if (x.partner_id === null) continue
      const a = Math.min(x.user_id, x.partner_id)
      const b = Math.max(x.user_id, x.partner_id)
      const conn = db.connections.find((c) => c.user_a_id === a && c.user_b_id === b)
      expect(conn, `紀錄 ${x.id} 的 ${x.user_id}-${x.partner_id} 未連結`).toBeDefined()
      const floor = [userCreated.get(x.user_id)!, userCreated.get(x.partner_id)!, conn!.created_at].sort().pop()!
      expect(x.happened_at > floor, `紀錄 ${x.id} 早於建立時間`).toBe(true)
    }
  })

  it('不使用外部網址', () => {
    const db = seeded()
    const blob = JSON.stringify(db.events)
    expect(blob).not.toMatch(/https?:\/\//)
  })
})
