import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { getDb } from '../db'
import { C, DEMO_USER_ID, U } from '../ids'
import { useMockSession } from '../testing'
import { matchProfile } from '../serializers/people'
import { scorePair } from '../logic/matching'
import { discoverMock } from './discover'

beforeEach(() => useMockSession())

describe('getRecommendations（§10.4）', () => {
  it('demo 的推薦含 柏宇(3)、品妤(4)、子晴(5)，皆 two_way 且排在最前', async () => {
    const list = await discoverMock.getRecommendations()
    const ids = list.map((c) => c.id)
    expect(ids).toEqual(expect.arrayContaining([U.boyu, U.pinyu, U.ziqing]))
    const top3 = list.slice(0, 3)
    expect(top3.map((c) => c.id).sort((a, b) => a - b)).toEqual([U.boyu, U.pinyu, U.ziqing])
    for (const card of top3) expect(card.match?.two_way).toBe(true)
  })

  it('推薦原因直接來自 scorePair，字串逐字相同（§10.3）', async () => {
    const db = getDb()
    const me = matchProfile(db, DEMO_USER_ID)
    const list = await discoverMock.getRecommendations()
    const boyu = list.find((c) => c.id === U.boyu)
    expect(boyu?.match).toEqual(scorePair(me, matchProfile(db, U.boyu)))
    expect(boyu?.match?.reasons[0]).toMatch(/^雙向互補：你能教對方「.+」，對方能教你「.+」$/)
  })

  it('排除自己、封鎖、已連結、pending（雙向）', async () => {
    const ids = (await discoverMock.getRecommendations(30)).map((c) => c.id)
    expect(ids).not.toContain(U.demo) // 自己
    expect(ids).not.toContain(U.haoyu) // demo 封鎖的浩宇
    expect(ids).not.toContain(U.yuki) // 已連結
    expect(ids).not.toContain(U.azhe) // 已連結
    expect(ids).not.toContain(U.mia) // 已連結
    expect(ids).not.toContain(U.kevin) // 對方已邀請 demo（pending）
    expect(ids).not.toContain(U.guanting) // demo 已邀請冠廷（pending）
  })

  it('不足 limit 時以新註冊、profile_completed 的人補位，match 為 score 0 的固定原因', async () => {
    // demo 的候選池：25 人 − 自己 − 封鎖 1 − 已連結 4 − pending 3 = 16 人，因此 limit=30 只能回 16 筆
    const list = await discoverMock.getRecommendations(30)
    expect(list.length).toBe(16)
    const ids = list.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    const fallback = list.filter((c) => c.match?.score === 0)
    expect(fallback.length).toBeGreaterThan(0)
    for (const card of fallback) {
      expect(card.match).toEqual({ score: 0, two_way: false, reasons: ['新加入的同學，打聲招呼吧'] })
    }
  })

  it('limit 預設 12、上限 30（超過上限等同 30）', async () => {
    expect((await discoverMock.getRecommendations()).length).toBe(12)
    expect(await discoverMock.getRecommendations(99)).toEqual(await discoverMock.getRecommendations(30))
  })

  it('未登入 → 401 unauthorized', async () => {
    setToken(null)
    await expect(discoverMock.getRecommendations()).rejects.toMatchObject({ status: 401, code: 'unauthorized' })
  })
})

describe('searchPeople（§7.5 GET /api/users）', () => {
  it('topic=language 有結果，且不排除已連結者（Yuki 會出現）', async () => {
    const page = await discoverMock.searchPeople({ topic: 'language' })
    expect(page.total).toBeGreaterThan(0)
    expect(page.items.map((c) => c.id)).toContain(U.yuki)
    for (const card of page.items) expect(card.match).not.toBeNull()
  })

  it('排除被 demo 封鎖的浩宇與自己', async () => {
    const page = await discoverMock.searchPeople({ page_size: 50 })
    const ids = page.items.map((c) => c.id)
    expect(ids).not.toContain(U.demo)
    expect(ids).not.toContain(U.haoyu)
  })

  it('sort=newest 依 created_at 新→舊；sort=match 依 score 遞減', async () => {
    const newest = (await discoverMock.searchPeople({ sort: 'newest', page_size: 50 })).items
    expect(newest[0].id).toBeGreaterThanOrEqual(newest[1].id)
    const byMatch = (await discoverMock.searchPeople({ sort: 'match', page_size: 50 })).items
    for (let i = 1; i < byMatch.length; i++) {
      expect(byMatch[i - 1].match!.score).toBeGreaterThanOrEqual(byMatch[i].match!.score)
    }
  })

  it('course 條件不分大小寫比對每張卡片的 have 課程；分頁回傳 page 與 page_size', async () => {
    const all = await discoverMock.searchPeople({ course: '初級會計', page_size: 50 })
    expect(all.total).toBeGreaterThan(0)
    for (const card of all.items) {
      expect(card.have_tags.some((t) => t.category === 'course' && t.name === '初級會計')).toBe(true)
    }

    const page = await discoverMock.searchPeople({ page: 1, page_size: 2 })
    expect(page.page).toBe(1)
    expect(page.page_size).toBe(2)
    expect(page.items.length).toBeLessThanOrEqual(2)
  })

  it('skill／language／interest／need 篩選不分大小寫、忽略前後空白（與 course 一致）', async () => {
    const db = getDb()
    const cases = [
      { key: 'skill', category: 'skill' },
      { key: 'language', category: 'language' },
      { key: 'interest', category: 'interest' },
      { key: 'need', category: 'need' },
    ] as const
    for (const { key, category } of cases) {
      const tag = db.tags.find(
        (t) =>
          t.category === category &&
          db.user_tags.some((ut) => ut.tag_id === t.id && (category === 'need' || ut.kind === 'have')),
      )
      expect(tag, `seed 需有 ${category} 標籤`).toBeDefined()
      const exact = await discoverMock.searchPeople({ [key]: tag!.name, page_size: 50 })
      expect(exact.total).toBeGreaterThan(0)
      const mangled = await discoverMock.searchPeople({
        [key]: `  ${tag!.name.toUpperCase()}  `,
        page_size: 50,
      })
      expect(mangled.total, key).toBe(exact.total)
    }
  })

  it('grade 等值篩選會改變結果', async () => {
    const page = await discoverMock.searchPeople({ grade: '碩士', page_size: 50 })
    expect(page.items.length).toBeGreaterThan(0)
    for (const card of page.items) expect(card.grade).toBe('碩士')
  })
})

describe('searchAll（§7.5 GET /api/search）', () => {
  it('q=Python 同時回傳人物、貼文與社群，並有分組 total', async () => {
    const res = await discoverMock.searchAll({ q: 'Python' })
    expect(res.posts_total).toBeGreaterThan(0)
    expect(res.communities.map((c) => c.id)).toContain(C.python)
    expect(res.communities_total).toBeGreaterThan(0)
    expect(res.people_total).toBeGreaterThanOrEqual(res.people.length)
  })

  it('type 非 all 時其他類別為空陣列且 total 為 0', async () => {
    const res = await discoverMock.searchAll({ q: 'Python', type: 'people' })
    expect(res.posts).toEqual([])
    expect(res.posts_total).toBe(0)
    expect(res.communities).toEqual([])
    expect(res.communities_total).toBe(0)
  })

  it('q 去除前後空白後為空、或超過 50 字 → 422 validation_error', async () => {
    await expect(discoverMock.searchAll({ q: '   ' })).rejects.toMatchObject({ status: 422, code: 'validation_error' })
    await expect(discoverMock.searchAll({ q: 'a'.repeat(51) })).rejects.toMatchObject({
      status: 422,
      code: 'validation_error',
    })
  })
})

describe('getTopicStats（§5.11）', () => {
  it('五個主題依 §5.11 順序，people_count 與 post_count 都 > 0', async () => {
    const stats = await discoverMock.getTopicStats()
    expect(stats.map((s) => s.topic)).toEqual(['course', 'language', 'skill', 'interest', 'project'])
    for (const s of stats) {
      expect(s.people_count).toBeGreaterThan(0)
      expect(s.post_count).toBeGreaterThan(0)
    }
  })
})

describe('getPublicPeers（§7.5，公開端點）', () => {
  it('未登入（setToken(null)）也能成功，只露出 id／nickname／avatar_url／headline_tag', async () => {
    setToken(null)
    const res = await discoverMock.getPublicPeers()
    expect(res.total_users).toBeGreaterThan(0)
    expect(res.peers.length).toBeGreaterThan(0)
    for (const peer of res.peers) {
      expect(Object.keys(peer).sort()).toEqual(['avatar_url', 'headline_tag', 'id', 'nickname'])
    }
  })

  it('只列 profile_completed 者，依加入時間新→舊；limit 預設 40、上限 60', async () => {
    const res = await discoverMock.getPublicPeers()
    const ids = res.peers.map((p) => p.id)
    expect(ids[0]).toBeGreaterThanOrEqual(ids[1])
    expect(ids.length).toBeLessThanOrEqual(40)
    expect((await discoverMock.getPublicPeers(999)).peers.length).toBeLessThanOrEqual(60)
  })
})
