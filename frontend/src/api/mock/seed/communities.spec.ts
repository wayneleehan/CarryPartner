import { beforeEach, describe, expect, it } from 'vitest'
import { at } from '../clock'
import { emptyDb } from '../db'
import type { MockDb } from '../schema'
import { C, U } from '../ids'
import { seedCommunities } from './communities'

describe('seedCommunities', () => {
  let db: MockDb

  beforeEach(() => {
    db = emptyDb()
    seedCommunities(db)
  })

  const membersOf = (communityId: number) => db.community_members.filter((m) => m.community_id === communityId)
  const roleOf = (communityId: number, userId: number) =>
    db.community_members.find((m) => m.community_id === communityId && m.user_id === userId)?.role

  it('寫入 6 個社群，ID 與 §13.4 相同，owner 與 creator_id 一致', () => {
    expect(db.communities.map((c) => c.id)).toEqual([1, 2, 3, 4, 5, 6])
    for (const c of db.communities) {
      const owners = membersOf(c.id).filter((m) => m.role === 'owner')
      expect(owners).toHaveLength(1)
      expect(owners[0].user_id).toBe(c.creator_id)
      expect(c.avatar_url).toBe(`/demo/community-${c.id}.jpg`)
    }
  })

  it('公開／私密與上限照 §13.4', () => {
    const byId = Object.fromEntries(db.communities.map((c) => [c.id, c]))
    expect(byId[C.python].visibility).toBe('public')
    expect(byId[C.photo].visibility).toBe('public')
    expect(byId[C.accounting].visibility).toBe('private')
    expect(byId[C.japanese].visibility).toBe('public')
    expect(byId[C.badminton].visibility).toBe('public')
    expect(byId[C.project].visibility).toBe('private')
    expect(byId[C.photo].max_members).toBe(10)
    expect(byId[C.python].max_members).toBe(50)
  })

  it('成員人數照 §13.4；校園攝影同好會已達上限', () => {
    const counts = Object.fromEntries(db.communities.map((c) => [c.id, membersOf(c.id).length]))
    expect(counts).toEqual({ 1: 14, 2: 10, 3: 8, 4: 9, 5: 8, 6: 6 })
    const photo = db.communities.find((c) => c.id === C.photo)!
    expect(membersOf(C.photo).length).toBe(photo.max_members)
  })

  it('demo 的角色：社群 1、5 為成員，社群 6 為管理員，其他不是成員', () => {
    expect(roleOf(C.python, U.demo)).toBe('member')
    expect(roleOf(C.badminton, U.demo)).toBe('member')
    expect(roleOf(C.project, U.demo)).toBe('admin')
    expect(roleOf(C.photo, U.demo)).toBeUndefined()
    expect(roleOf(C.accounting, U.demo)).toBeUndefined()
    expect(roleOf(C.japanese, U.demo)).toBeUndefined()
  })

  it('入會申請：12→6、10→3 pending；demo 收到 3 號社群的 pending 邀請；另有 2 筆 approved 歷史', () => {
    const pending = db.community_join_requests.filter((r) => r.status === 'pending')
    expect(pending).toHaveLength(3)
    expect(pending.find((r) => r.user_id === U.siyu && r.community_id === C.project)?.direction).toBe('request')
    expect(pending.find((r) => r.user_id === U.xiaoyu && r.community_id === C.accounting)?.direction).toBe('request')
    const invite = pending.find((r) => r.direction === 'invite')
    expect(invite).toMatchObject({ community_id: C.accounting, user_id: U.demo, invited_by: U.pinyu })
    expect(db.community_join_requests.filter((r) => r.status === 'approved')).toHaveLength(2)
  })

  it('同一 (社群, 使用者) 最多一筆 pending', () => {
    const keys = db.community_join_requests
      .filter((r) => r.status === 'pending')
      .map((r) => `${r.community_id}:${r.user_id}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('每個社群 1–3 則公告，且至少一則置頂', () => {
    for (const c of db.communities) {
      const rows = db.community_announcements.filter((a) => a.community_id === c.id)
      expect(rows.length).toBeGreaterThanOrEqual(1)
      expect(rows.length).toBeLessThanOrEqual(3)
      expect(rows.some((a) => a.is_pinned)).toBe(true)
    }
  })

  it('每個社群 2–4 個標籤，且 category 屬於社群允許的五類', () => {
    const allowed = new Set(['course', 'skill', 'sport', 'language', 'interest'])
    for (const c of db.communities) {
      const tags = db.community_tags.filter((t) => t.community_id === c.id)
      expect(tags.length).toBeGreaterThanOrEqual(2)
      expect(tags.length).toBeLessThanOrEqual(4)
      for (const t of tags) {
        const tag = db.tags.find((x) => x.id === t.tag_id)!
        expect(allowed.has(tag.category)).toBe(true)
      }
    }
  })

  it('聊天每社群 8–20 則，發送者都是該社群成員，時間在最近 1–6 天', () => {
    const from = at(-7, '00:00')
    const to = at(0, '00:00')
    for (const c of db.communities) {
      const rows = db.community_messages.filter((m) => m.community_id === c.id)
      expect(rows.length).toBeGreaterThanOrEqual(8)
      expect(rows.length).toBeLessThanOrEqual(20)
      for (const m of rows) {
        expect(membersOf(c.id).some((mem) => mem.user_id === m.sender_id)).toBe(true)
        expect(m.created_at >= from && m.created_at < to).toBe(true)
      }
    }
  })

  it('每社群 1 個目標，4–6 個項目，截止日在 D+7～D+30，完成者都是成員且部分完成', () => {
    const lo = at(7, '00:00').slice(0, 10)
    const hi = at(30, '00:00').slice(0, 10)
    expect(db.community_goals.map((g) => g.community_id).sort()).toEqual([1, 2, 3, 4, 5, 6])
    for (const g of db.community_goals) {
      expect(g.due_date! >= lo && g.due_date! <= hi).toBe(true)
      const items = db.goal_items.filter((i) => i.goal_id === g.id)
      expect(items.length).toBeGreaterThanOrEqual(4)
      expect(items.length).toBeLessThanOrEqual(6)
      const done = db.goal_item_completions.filter((c) => items.some((i) => i.id === c.item_id))
      expect(done.length).toBeGreaterThan(0)
      expect(done.length).toBeLessThan(items.length * membersOf(g.community_id).length)
      for (const d of done) {
        expect(membersOf(g.community_id).some((m) => m.user_id === d.user_id)).toBe(true)
      }
    }
    const accountingGoal = db.community_goals.find((g) => g.community_id === C.accounting)!
    expect(accountingGoal.title).toContain('初級會計')
  })

  it('不含「候補」字樣，且所有圖片都是 /demo/*.jpg', () => {
    const texts = [
      ...db.communities.map((c) => `${c.name}${c.description}${c.goal_text}`),
      ...db.community_announcements.map((a) => `${a.title}${a.body}`),
      ...db.community_messages.map((m) => m.body),
      ...db.community_goals.map((g) => `${g.title}${g.description}`),
    ]
    expect(texts.some((t) => t.includes('候補'))).toBe(false)
    for (const c of db.communities) expect(c.avatar_url).toMatch(/^\/demo\/[\w-]+\.jpg$/)
  })

  it('日期格式正確：due_date 為 YYYY-MM-DD，completed_at 與 joined_at 為 YYYY-MM-DDTHH:mm:ss', () => {
    const dateRe = /^\d{4}-\d{2}-\d{2}$/
    const dtRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/
    for (const g of db.community_goals) expect(g.due_date).toMatch(dateRe)
    for (const c of db.goal_item_completions) expect(c.completed_at).toMatch(dtRe)
    for (const m of db.community_members) expect(m.joined_at).toMatch(dtRe)
  })

  it('成員 joined_at 不早於社群 created_at', () => {
    for (const m of db.community_members) {
      const community = db.communities.find((c) => c.id === m.community_id)!
      expect(m.joined_at >= community.created_at).toBe(true)
    }
  })

  it('每個社群的聊天依 created_at 由舊到新排列（寫入順序即時間順序）', () => {
    for (const c of db.communities) {
      const times = db.community_messages.filter((m) => m.community_id === c.id).map((m) => m.created_at)
      const sorted = [...times].sort()
      expect(times).toEqual(sorted)
    }
  })
})
