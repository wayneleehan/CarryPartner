import { describe, expect, it } from 'vitest'
import { at, nowStr } from '../clock'
import { emptyDb } from '../db'
import { NEED_PRESETS } from '@/constants'
import { seedPosts } from './posts'

const ALLOWED_TAG_CATEGORIES = ['course', 'skill', 'sport', 'language', 'interest']

function seeded() {
  const db = emptyDb()
  seedPosts(db)
  return db
}

describe('seedPosts（論壇 F15）', () => {
  it('寫入 18 篇貼文，ID 為 1–18', () => {
    const db = seeded()
    expect(db.posts).toHaveLength(18)
    expect(db.posts.map((p) => p.id)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1))
  })

  it('四個分類都有，數量符合 §13.4（課程 5、興趣 3、語言 4、招募 6）', () => {
    const db = seeded()
    const count = (cat: string) => db.posts.filter((p) => p.category === cat).length
    expect(count('course')).toBe(5)
    expect(count('interest')).toBe(3)
    expect(count('language')).toBe(4)
    expect(count('recruit')).toBe(6)
  })

  it('招募貼文：六篇，徵求中／已額滿／已結束都有；headcount 只在招募貼文', () => {
    const db = seeded()
    const recruits = db.posts.filter((p) => p.category === 'recruit')
    expect(recruits).toHaveLength(6)
    const statuses = recruits.map((p) => p.recruit_status)
    expect(statuses.filter((s) => s === 'open')).toHaveLength(4)
    expect(statuses.filter((s) => s === 'full')).toHaveLength(1)
    expect(statuses.filter((s) => s === 'closed')).toHaveLength(1)
    for (const p of recruits) expect(p.headcount).toBeGreaterThanOrEqual(1)
    for (const p of db.posts.filter((p) => p.category !== 'recruit')) {
      expect(p.headcount).toBeNull()
      expect(p.recruit_status).toBeNull()
    }
  })

  it('P1、P4、P6、P8、P10、P13 有封面，其餘沒有', () => {
    const db = seeded()
    const withImage = db.posts.filter((p) => p.image_url !== null).map((p) => p.id)
    expect(withImage).toEqual([1, 4, 6, 8, 10, 13])
    for (const p of db.posts) {
      if (p.image_url) expect(p.image_url).toMatch(/^\/demo\/cover-\d{2}\.jpg$/)
    }
  })

  it('內文 80–300 字、need_type 為需求預設值、time_slots 非空', () => {
    const db = seeded()
    for (const p of db.posts) {
      expect(p.body.length).toBeGreaterThanOrEqual(80)
      expect(p.body.length).toBeLessThanOrEqual(300)
      expect(NEED_PRESETS).toContain(p.need_type)
      expect(p.time_slots.length).toBeGreaterThan(0)
    }
  })

  it('每篇貼文 1–4 個標籤，且只用允許的標籤分類', () => {
    const db = seeded()
    for (const p of db.posts) {
      const tags = db.post_tags.filter((t) => t.post_id === p.id)
      expect(tags.length).toBeGreaterThanOrEqual(1)
      expect(tags.length).toBeLessThanOrEqual(4)
      for (const t of tags) {
        const tag = db.tags.find((x) => x.id === t.tag_id)
        expect(ALLOWED_TAG_CATEGORIES).toContain(tag?.category)
      }
    }
  })

  it('留言每篇 0–6 則，至少一篇有回覆，回覆只指向頂層留言', () => {
    const db = seeded()
    for (const p of db.posts) {
      const cs = db.post_comments.filter((c) => c.post_id === p.id)
      expect(cs.length).toBeLessThanOrEqual(6)
    }
    const replies = db.post_comments.filter((c) => c.parent_id !== null)
    expect(replies.length).toBeGreaterThan(0)
    for (const r of replies) {
      const parent = db.post_comments.find((c) => c.id === r.parent_id)
      expect(parent?.post_id).toBe(r.post_id)
      expect(parent?.parent_id).toBeNull()
    }
  })

  it('按讚每篇 0–15 人、不重複、使用者 1–25', () => {
    const db = seeded()
    for (const p of db.posts) {
      const likes = db.post_likes.filter((l) => l.post_id === p.id)
      expect(likes.length).toBeLessThanOrEqual(15)
      const users = likes.map((l) => l.user_id)
      expect(new Set(users).size).toBe(users.length)
      for (const u of users) expect(u >= 1 && u <= 25).toBe(true)
    }
  })

  it('作者不按自己的讚；P12、P14、P15 demo 未按讚；demo 留言約 8–10 篇', () => {
    const db = seeded()
    for (const p of db.posts) {
      expect(db.post_likes.some((l) => l.post_id === p.id && l.user_id === p.author_id)).toBe(false)
    }
    for (const id of [12, 14, 15]) {
      expect(db.post_likes.some((l) => l.post_id === id && l.user_id === 1)).toBe(false)
    }
    const demoCommentPosts = new Set(db.post_comments.filter((c) => c.author_id === 1).map((c) => c.post_id))
    expect(demoCommentPosts.size).toBeGreaterThanOrEqual(8)
    expect(demoCommentPosts.size).toBeLessThanOrEqual(10)
  })

  it('demo（ID 1）收藏 P1、P4、P7', () => {
    const db = seeded()
    const saved = db.saved_posts.filter((s) => s.user_id === 1).map((s) => s.post_id).sort((a, b) => a - b)
    expect(saved).toEqual([1, 4, 7])
  })

  it('created_at 落在 D-20 到現在之間；P11 為 D-2；P18 為今天', () => {
    const db = seeded()
    const earliest = at(-20, '00:00')
    const now = nowStr()
    for (const p of db.posts) {
      expect(p.created_at >= earliest).toBe(true)
      expect(p.created_at <= now).toBe(true)
    }
    expect(db.posts.find((p) => p.id === 11)?.created_at.slice(0, 10)).toBe(at(-2, '00:00').slice(0, 10))
    // P18 是「現在往前 50 分鐘」，跨午夜時可能落在昨天
    const p18 = db.posts.find((p) => p.id === 18)
    expect(p18 !== undefined && p18.created_at >= at(-1, '00:00')).toBe(true)
  })

  it('只寫正規化欄位，不含衍生欄位', () => {
    const db = seeded()
    const derived = ['comment_count', 'like_count', 'is_saved', 'is_liked', 'liked_by_me', 'replies']
    for (const p of db.posts) for (const k of derived) expect(k in p).toBe(false)
    for (const c of db.post_comments) expect('replies' in c).toBe(false)
  })
})
