import { describe, expect, it } from 'vitest'
import { at } from '../clock'
import { emptyDb } from '../db'
import { DEMO_PASSWORD, U } from '../ids'
import type { MockDb, UserTagRow } from '../schema'
import { seedPeople } from './people'

function build(): MockDb {
  const db = emptyDb()
  seedPeople(db)
  return db
}

/** 「類別:名稱」集合，依 kind 篩選。 */
function tagKeys(db: MockDb, userId: number, kind: 'have' | 'want'): Set<string> {
  const keys = new Set<string>()
  for (const ut of db.user_tags) {
    if (ut.user_id !== userId || ut.kind !== kind) continue
    const tag = db.tags.find((t) => t.id === ut.tag_id)
    if (!tag) continue
    keys.add(`${tag.category}:${tag.name}`)
  }
  return keys
}

function intersects(a: Set<string>, b: Set<string>): boolean {
  for (const x of a) if (b.has(x)) return true
  return false
}

function connectedPartners(db: MockDb, userId: number): number[] {
  return db.connections
    .filter((c) => c.user_a_id === userId || c.user_b_id === userId)
    .map((c) => (c.user_a_id === userId ? c.user_b_id : c.user_a_id))
}

describe('seed/people（F14）', () => {
  it('寫入 25 位使用者，id 為 1–25 且 email、密碼、頭像規則正確', () => {
    const db = build()
    expect(db.users).toHaveLength(25)
    expect(db.users.map((u) => u.id)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
    for (const u of db.users) {
      expect(u.email).toBe(`${u.username}@demo.curry.tw`)
      expect(u.password).toBe(DEMO_PASSWORD)
      expect(u.is_active).toBe(true)
      expect(u.avatar_url === null).toBe(u.id % 3 === 0)
      if (u.avatar_url) expect(u.avatar_url).toMatch(/^\/demo\/avatar-\d{2}\.jpg$/)
    }
    const usernames = new Set(db.users.map((u) => u.username))
    expect(usernames.size).toBe(25)
  })

  it('demo 帳號照 §13.4：小咖哩、政大資管大二', () => {
    const demo = build().users.find((u) => u.id === U.demo)
    expect(demo).toMatchObject({
      username: 'demo',
      nickname: '小咖哩',
      school: '國立政治大學',
      department: '資訊管理學系',
      grade: '大二',
    })
  })

  it('20–25 號在最近 3 天內註冊，ID 越大越新', () => {
    const db = build()
    const threeDaysAgo = at(-3, '00:00')
    for (const u of db.users.filter((x) => x.id >= 20)) expect(u.created_at > threeDaysAgo).toBe(true)
    const old = db.users.find((u) => u.id === 1)!.created_at
    const newest = db.users.find((u) => u.id === 25)!.created_at
    expect(old < newest).toBe(true)
  })

  it('標籤：每人 4–10 個 have（含 1–3 個 trait）、2–5 個 want、1–3 個 need；trait 只能 have，need 只能 want', () => {
    const db = build()
    const tagOf = (ut: UserTagRow) => db.tags.find((t) => t.id === ut.tag_id)!
    for (const u of db.users) {
      const mine = db.user_tags.filter((ut) => ut.user_id === u.id)
      const have = mine.filter((ut) => ut.kind === 'have')
      const haveNonTrait = have.filter((ut) => tagOf(ut).category !== 'trait')
      const traits = have.filter((ut) => tagOf(ut).category === 'trait')
      const want = mine.filter((ut) => ut.kind === 'want' && tagOf(ut).category !== 'need')
      const need = mine.filter((ut) => tagOf(ut).category === 'need')
      expect(have.length, `u${u.id} have`).toBeGreaterThanOrEqual(4)
      expect(have.length, `u${u.id} have`).toBeLessThanOrEqual(10)
      expect(traits.length, `u${u.id} traits`).toBeGreaterThanOrEqual(1)
      expect(traits.length, `u${u.id} traits`).toBeLessThanOrEqual(3)
      expect(haveNonTrait.length + traits.length).toBe(have.length)
      expect(want.length, `u${u.id} want`).toBeGreaterThanOrEqual(2)
      expect(want.length, `u${u.id} want`).toBeLessThanOrEqual(5)
      expect(need.length, `u${u.id} need`).toBeGreaterThanOrEqual(1)
      expect(need.length, `u${u.id} need`).toBeLessThanOrEqual(3)
      expect(need.every((ut) => ut.kind === 'want')).toBe(true)
      const keys = mine.map((ut) => `${ut.tag_id}:${ut.kind}`)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('demo 的標籤照 §13.2 設定（類別正確）', () => {
    const db = build()
    const have = tagKeys(db, U.demo, 'have')
    const want = tagKeys(db, U.demo, 'want')
    expect(have).toEqual(
      new Set([
        'course:經濟學原理',
        'skill:Excel',
        'skill:簡報設計',
        'interest:攝影',
        'sport:羽球',
        'trait:擅長報告',
        'trait:很會統整筆記',
      ]),
    )
    expect(want).toEqual(new Set(['skill:Python', 'language:日文', 'course:初級會計', 'skill:影片剪輯', 'need:找讀書夥伴', 'need:語言交換']))
  })

  it('Yuki、柏宇、品妤、子晴與 demo 雙向互補（同類別比對）', () => {
    const db = build()
    const demoHave = tagKeys(db, U.demo, 'have')
    const demoWant = tagKeys(db, U.demo, 'want')
    for (const id of [U.yuki, U.boyu, U.pinyu, U.ziqing]) {
      expect(intersects(demoWant, tagKeys(db, id, 'have')), `u${id} 擁有 demo 想要的`).toBe(true)
      expect(intersects(demoHave, tagKeys(db, id, 'want')), `u${id} 想要 demo 擁有的`).toBe(true)
    }
  })

  it('demo 的推薦候選（未連結者）至少 3 位雙向互補，含 柏宇、品妤、子晴', () => {
    const db = build()
    const partners = new Set(connectedPartners(db, U.demo))
    const demoHave = tagKeys(db, U.demo, 'have')
    const demoWant = tagKeys(db, U.demo, 'want')
    const twoWay: number[] = []
    for (const u of db.users) {
      if (u.id === U.demo || partners.has(u.id)) continue
      if (intersects(demoWant, tagKeys(db, u.id, 'have')) && intersects(demoHave, tagKeys(db, u.id, 'want'))) {
        twoWay.push(u.id)
      }
    }
    expect(twoWay.length).toBeGreaterThanOrEqual(3)
    expect(twoWay).toEqual(expect.arrayContaining([U.boyu, U.pinyu, U.ziqing]))
  })

  it('各分類與需求標籤的人數足夠展示', () => {
    const db = build()
    const countHave = (category: string) =>
      new Set(
        db.user_tags
          .filter((ut) => ut.kind === 'have' && db.tags.find((t) => t.id === ut.tag_id)?.category === category)
          .map((ut) => ut.user_id),
      ).size
    expect(countHave('language')).toBeGreaterThanOrEqual(6)
    expect(countHave('course')).toBeGreaterThanOrEqual(6)
    expect(countHave('skill')).toBeGreaterThanOrEqual(6)
    expect(countHave('interest') + countHave('sport')).toBeGreaterThanOrEqual(6)
    const groupNeeds = new Set(
      db.user_tags
        .filter((ut) => {
          const tag = db.tags.find((t) => t.id === ut.tag_id)
          return tag?.category === 'need' && (tag.name === '專案合作' || tag.name === '找分組組員')
        })
        .map((ut) => ut.user_id),
    )
    expect(groupNeeds.size).toBeGreaterThanOrEqual(4)
  })

  it('連結：demo 與 2、6、7、8 已連結；a < b；無重複', () => {
    const db = build()
    for (const c of db.connections) expect(c.user_a_id).toBeLessThan(c.user_b_id)
    const pairs = db.connections.map((c) => `${c.user_a_id}-${c.user_b_id}`)
    expect(new Set(pairs).size).toBe(pairs.length)
    expect(connectedPartners(db, U.demo).sort((a, b) => a - b)).toEqual([U.yuki, U.azhe, U.mia, U.xiaoyun])
    expect(db.connections.length).toBeGreaterThanOrEqual(20)
  })

  it('邀請：demo 收到 2 筆 pending（9、10）、送出 1 筆 pending（給 11）；同一對至多一筆 pending', () => {
    const db = build()
    const pending = db.invitations.filter((i) => i.status === 'pending')
    expect(pending.filter((i) => i.receiver_id === U.demo).map((i) => i.sender_id).sort((a, b) => a - b)).toEqual([9, 10])
    const sent = pending.filter((i) => i.sender_id === U.demo)
    expect(sent).toHaveLength(1)
    expect(sent[0].receiver_id).toBe(U.guanting)
    expect(sent[0].post_id).toBe(15)
    const pairKeys = pending.map((i) => [i.sender_id, i.receiver_id].sort().join('-'))
    expect(new Set(pairKeys).size).toBe(pairKeys.length)
    const history = db.invitations.filter((i) => i.status !== 'pending')
    expect(history.length).toBeGreaterThanOrEqual(6)
    expect(history.length).toBeLessThanOrEqual(8)
    // 已接受的邀請都有對應連結
    for (const inv of db.invitations.filter((i) => i.status === 'accepted')) {
      expect(db.connections.some((c) => c.invitation_id === inv.id)).toBe(true)
    }
  })

  it('私訊：demo 未讀 3 則（Yuki 2、Mia 1），阿哲全已讀，浩宇 2 則舊訊息', () => {
    const db = build()
    const unread = db.messages.filter((m) => m.receiver_id === U.demo && m.read_at === null)
    expect(unread).toHaveLength(3)
    expect(unread.filter((m) => m.sender_id === U.yuki)).toHaveLength(2)
    expect(unread.filter((m) => m.sender_id === U.mia)).toHaveLength(1)
    const withYuki = db.messages.filter((m) => [m.sender_id, m.receiver_id].sort().join('-') === `1-${U.yuki}`)
    expect(withYuki).toHaveLength(10)
    const withAzhe = db.messages.filter((m) => [m.sender_id, m.receiver_id].sort().join('-') === `1-${U.azhe}`)
    expect(withAzhe).toHaveLength(6)
    expect(withAzhe.every((m) => m.read_at !== null)).toBe(true)
    const withMia = db.messages.filter((m) => [m.sender_id, m.receiver_id].sort().join('-') === `1-${U.mia}`)
    expect(withMia).toHaveLength(8)
    const withHaoyu = db.messages.filter((m) => [m.sender_id, m.receiver_id].sort().join('-') === `1-${U.haoyu}`)
    expect(withHaoyu).toHaveLength(2)
  })

  it('封鎖：demo 封鎖 浩宇（25）', () => {
    const db = build()
    expect(db.blocks).toHaveLength(1)
    expect(db.blocks[0]).toMatchObject({ blocker_id: U.demo, blocked_id: U.haoyu })
  })

  it('Badge：demo 收到 5 個（小芸的 helpful 為隱藏）；送出者都與收件者已連結', () => {
    const db = build()
    const received = db.badges.filter((b) => b.receiver_id === U.demo)
    expect(received).toHaveLength(5)
    expect(received.filter((b) => b.hidden)).toHaveLength(1)
    expect(received.find((b) => b.hidden)).toMatchObject({ giver_id: U.xiaoyun, badge_type: 'helpful' })
    expect(db.badges.length).toBeGreaterThanOrEqual(25)
    for (const b of db.badges) {
      expect(connectedPartners(db, b.receiver_id)).toContain(b.giver_id)
    }
    const keys = db.badges.map((b) => `${b.receiver_id}:${b.giver_id}:${b.badge_type}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('收藏：demo 收藏柏宇（3）與子晴（5）', () => {
    const db = build()
    const saved = db.saved_users.filter((s) => s.user_id === U.demo).map((s) => s.target_id).sort((a, b) => a - b)
    expect(saved).toEqual([U.boyu, U.ziqing])
  })

  it('時間順序：連結、邀請、封鎖、收藏、私訊都不早於雙方加入時間；Badge 不早於連結', () => {
    const db = build()
    const joined = new Map(db.users.map((u) => [u.id, u.created_at]))
    const afterBoth = (a: number, b: number, t: string) => t >= joined.get(a)! && t >= joined.get(b)!
    for (const c of db.connections) {
      expect(afterBoth(c.user_a_id, c.user_b_id, c.created_at), `connection ${c.id}`).toBe(true)
    }
    for (const inv of db.invitations) {
      expect(afterBoth(inv.sender_id, inv.receiver_id, inv.created_at), `invitation ${inv.id}`).toBe(true)
      if (inv.responded_at) {
        expect(afterBoth(inv.sender_id, inv.receiver_id, inv.responded_at), `invitation ${inv.id} responded`).toBe(true)
      }
    }
    for (const b of db.blocks) {
      expect(afterBoth(b.blocker_id, b.blocked_id, b.created_at), `block ${b.id}`).toBe(true)
    }
    for (const s of db.saved_users) {
      expect(afterBoth(s.user_id, s.target_id, s.created_at), `saved ${s.user_id}-${s.target_id}`).toBe(true)
    }
    // 25 號的私訊依 spec 為封鎖前的 D-20 舊訊息，其餘私訊都必須晚於雙方加入
    const day20 = at(-20, '00:00').slice(0, 10)
    for (const m of db.messages) {
      if (m.sender_id === U.haoyu || m.receiver_id === U.haoyu) {
        expect(m.created_at.startsWith(day20), `message ${m.id} with user 25`).toBe(true)
        continue
      }
      expect(afterBoth(m.sender_id, m.receiver_id, m.created_at), `message ${m.id}`).toBe(true)
    }
    for (const b of db.badges) {
      expect(afterBoth(b.giver_id, b.receiver_id, b.created_at), `badge ${b.id}`).toBe(true)
      const lo = Math.min(b.giver_id, b.receiver_id)
      const hi = Math.max(b.giver_id, b.receiver_id)
      const conn = db.connections.find((c) => c.user_a_id === lo && c.user_b_id === hi)
      expect(conn, `badge ${b.id} 需有連結`).toBeDefined()
      expect(b.created_at >= conn!.created_at, `badge ${b.id} 不早於連結`).toBe(true)
    }
  })

  it('外鍵：所有 user_id 都指向存在的使用者，tag_id 都指向存在的標籤', () => {
    const db = build()
    const userIds = new Set(db.users.map((u) => u.id))
    const tagIds = new Set(db.tags.map((t) => t.id))
    for (const ut of db.user_tags) {
      expect(userIds.has(ut.user_id)).toBe(true)
      expect(tagIds.has(ut.tag_id)).toBe(true)
    }
    for (const row of [...db.invitations, ...db.connections, ...db.messages, ...db.blocks, ...db.badges, ...db.saved_users]) {
      const ids = [
        'sender_id' in row ? row.sender_id : undefined,
        'user_a_id' in row ? row.user_a_id : undefined,
        'receiver_id' in row ? row.receiver_id : undefined,
        'user_b_id' in row ? row.user_b_id : undefined,
        'giver_id' in row ? row.giver_id : undefined,
        'blocker_id' in row ? row.blocker_id : undefined,
        'user_id' in row ? row.user_id : undefined,
      ].filter((v): v is number => typeof v === 'number')
      for (const id of ids) expect(userIds.has(id)).toBe(true)
    }
  })
})
