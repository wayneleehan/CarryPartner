import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import type { TagCategory, TagRef, UserCard } from '../types'
import { discoverSupabase } from './discover'
import { callRpc } from './rpc'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

const tag = (id: number, name: string, category: TagCategory): TagRef => ({ id, name, category })

function card(id: number, p: Partial<UserCard> = {}): UserCard {
  return {
    id,
    username: `u${id}`,
    nickname: `N${id}`,
    avatar_url: null,
    school: '',
    department: '',
    grade: '',
    have_tags: [],
    want_tags: [],
    trait_tags: [],
    need_tags: [],
    collab_modes: [],
    time_slots: [],
    match: null,
    is_saved: false,
    connection_status: 'none',
    ...p,
  } as UserCard
}

const cand = (c: UserCard, completed = true, created_at = '2026-01-01T00:00:00') => ({ card: c, completed, created_at })

// 我：想學 Python（skill 1）、修過 經濟學（course 10）
const me = card(1, { want_tags: [tag(1, 'Python', 'skill')], have_tags: [tag(10, '經濟學', 'course')] })
// 單向：對方擅長 Python → B1＝3 分
const oneWay = (id: number) => card(id, { have_tags: [tag(1, 'Python', 'skill')] })
// 雙向：B1＋A2＋two_way → 10 分
const twoWay = (id: number) =>
  card(id, { have_tags: [tag(1, 'Python', 'skill')], want_tags: [tag(10, '經濟學', 'course')] })

function candidates(items: ReturnType<typeof cand>[]) {
  vi.mocked(callRpc).mockResolvedValue({ me, items })
}

describe('discoverSupabase.getRecommendations', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset()
  })

  it('以 purpose=recommend 呼叫 api_match_candidates', async () => {
    candidates([])
    await expect(discoverSupabase.getRecommendations()).resolves.toEqual([])
    expect(callRpc).toHaveBeenCalledWith('api_match_candidates', { p_query: { purpose: 'recommend' } })
  })

  it('門檻 score≥2；two_way 優先，再 score 遞減，再 id 遞減', async () => {
    candidates([
      cand(oneWay(5)),
      cand(twoWay(3)),
      cand(oneWay(9)),
      cand(card(7, { have_tags: [tag(99, '無關', 'skill')] }), false), // 0 分
    ])
    const out = await discoverSupabase.getRecommendations(3)
    expect(out.map((c) => c.id)).toEqual([3, 9, 5])
    expect(out[0].match).toMatchObject({ score: 10, two_way: true })
    expect(out[1].match).toMatchObject({ score: 3, two_way: false })
  })

  it('不足時以 completed 為真、created_at 新→舊（同時間 id 遞減）的人補位，match 為 fallback', async () => {
    candidates([
      cand(oneWay(5)),
      cand(card(20), true, '2026-02-01T00:00:00'),
      cand(card(21), true, '2026-03-01T00:00:00'),
      cand(card(22), false, '2026-04-01T00:00:00'), // 未完成：不補位
      cand(card(23), true, '2026-03-01T00:00:00'),
    ])
    const out = await discoverSupabase.getRecommendations(4)
    expect(out.map((c) => c.id)).toEqual([5, 23, 21, 20])
    expect(out[1].match).toEqual({ score: 0, two_way: false, reasons: ['新加入的同學，打聲招呼吧'] })
  })

  it('limit 預設 12、夾 1–30；補位也受 limit 限制', async () => {
    candidates(Array.from({ length: 40 }, (_, i) => cand(card(100 + i))))
    expect(await discoverSupabase.getRecommendations()).toHaveLength(12)
    expect(await discoverSupabase.getRecommendations(99)).toHaveLength(30)
    expect(await discoverSupabase.getRecommendations(0)).toHaveLength(1)
    expect(await discoverSupabase.getRecommendations(Number.NaN)).toHaveLength(12)
  })

  it('trait 與 need 併入 have／want 分組（trait 不計分，need 對 need 計 D1）', async () => {
    const meN = card(1, { want_tags: [tag(1, 'Python', 'skill')], need_tags: [tag(50, '專案合作', 'need')], trait_tags: [tag(60, '愛笑', 'trait')] })
    vi.mocked(callRpc).mockResolvedValue({
      me: meN,
      items: [cand(card(2, { need_tags: [tag(50, '專案合作', 'need')], trait_tags: [tag(60, '愛笑', 'trait')] }))],
    })
    const out = await discoverSupabase.getRecommendations(1)
    // 只有 D1（1 分）→ 低於門檻 → 走補位
    expect(out[0].match).toEqual({ score: 0, two_way: false, reasons: ['新加入的同學，打聲招呼吧'] })
  })

  it('回傳的卡片只含 UserCard 的 key，match 為新物件', async () => {
    const dirty = { ...oneWay(5), extra: 'x' } as UserCard
    candidates([cand(dirty)])
    const [out] = await discoverSupabase.getRecommendations(1)
    expect(Object.keys(out).sort()).toEqual(Object.keys(card(5)).sort())
    expect(out.match?.reasons).toEqual(['你想學「Python」，而對方擅長「Python」'])
  })

  it('RPC 的 ApiError 原樣往外丟', async () => {
    vi.mocked(callRpc).mockRejectedValue(new ApiError(401, 'unauthorized', '請先登入'))
    await expect(discoverSupabase.getRecommendations()).rejects.toMatchObject({ status: 401, code: 'unauthorized' })
  })
})

describe('discoverSupabase.searchPeople', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset()
  })

  it('篩選欄位帶進 p_query（purpose=search），sort／page／page_size 不送', async () => {
    candidates([])
    await discoverSupabase.searchPeople({ q: 'a', course: 'c', topic: 'skill', sort: 'newest', page: 2, page_size: 5 })
    expect(callRpc).toHaveBeenCalledWith('api_match_candidates', {
      p_query: { q: 'a', course: 'c', topic: 'skill', purpose: 'search' },
    })
  })

  it('sort 預設／match：score 遞減，同分 id 遞減', async () => {
    candidates([cand(oneWay(5)), cand(twoWay(3)), cand(oneWay(9)), cand(card(8))])
    const page = await discoverSupabase.searchPeople({})
    expect(page.items.map((c) => c.id)).toEqual([3, 9, 5, 8])
    expect(page.items[3].match).toMatchObject({ score: 0 }) // search 不做門檻：每張卡都計分
    expect(page).toMatchObject({ total: 4, page: 1, page_size: 20 })
  })

  it('sort=newest：created_at 遞減，同時間 id 遞減；match 仍計算', async () => {
    candidates([
      cand(card(1), true, '2026-01-01T00:00:00'),
      cand(oneWay(2), true, '2026-03-01T00:00:00'),
      cand(card(3), true, '2026-03-01T00:00:00'),
    ])
    const page = await discoverSupabase.searchPeople({ sort: 'newest' })
    expect(page.items.map((c) => c.id)).toEqual([3, 2, 1])
    expect(page.items[1].match?.score).toBe(3)
  })

  it('分頁規則同 mock paginate：page_size 夾 1–50、page 至少 1', async () => {
    candidates(Array.from({ length: 7 }, (_, i) => cand(card(i + 1))))
    const p2 = await discoverSupabase.searchPeople({ page: 2, page_size: 3 })
    expect(p2.items.map((c) => c.id)).toEqual([4, 3, 2])
    expect(p2).toMatchObject({ total: 7, page: 2, page_size: 3 })
    const p3 = await discoverSupabase.searchPeople({ page: 3, page_size: 3 })
    expect(p3.items.map((c) => c.id)).toEqual([1])
    expect(await discoverSupabase.searchPeople({ page: 0, page_size: 0 })).toMatchObject({ page: 1, page_size: 1 })
    expect(await discoverSupabase.searchPeople({ page: -4, page_size: 999 })).toMatchObject({ page: 1, page_size: 50 })
    expect((await discoverSupabase.searchPeople({ page: 9 })).items).toEqual([])
  })
})

describe('discoverSupabase.searchAll', () => {
  const rest = { posts: [{ id: 1 }], posts_total: 4, communities: [{ id: 2 }], communities_total: 5 }

  beforeEach(() => {
    vi.mocked(callRpc).mockReset()
    vi.mocked(callRpc).mockImplementation(async (fn) =>
      fn === 'api_search' ? rest : { me, items: [cand(oneWay(5)), cand(twoWay(3)), cand(card(8)), cand(oneWay(9))] },
    )
  })

  it('all：api_search（預設 limit 6）＋人物候選（search 模式、q）', async () => {
    const out = await discoverSupabase.searchAll({ q: 'py' })
    expect(callRpc).toHaveBeenCalledWith('api_search', { p_query: { q: 'py', type: 'all', limit: 6 } })
    expect(callRpc).toHaveBeenCalledWith('api_match_candidates', { p_query: { purpose: 'search', q: 'py' } })
    expect(out.people.map((c) => c.id)).toEqual([3, 9, 5, 8])
    expect(out).toMatchObject({ people_total: 4, posts_total: 4, communities_total: 5, posts: rest.posts, communities: rest.communities })
  })

  it('people 部分取前 limit 筆但 total 為全部；limit 夾 1–20', async () => {
    const out = await discoverSupabase.searchAll({ q: 'py', limit: 2 })
    expect(out.people.map((c) => c.id)).toEqual([3, 9])
    expect(out.people_total).toBe(4)
    await discoverSupabase.searchAll({ q: 'py', limit: 99 })
    expect(callRpc).toHaveBeenCalledWith('api_search', { p_query: { q: 'py', type: 'all', limit: 20 } })
  })

  it('type=posts：不查人物，people 為空、total 0', async () => {
    const out = await discoverSupabase.searchAll({ q: 'py', type: 'posts' })
    expect(callRpc).not.toHaveBeenCalledWith('api_match_candidates', expect.anything())
    expect(out.people).toEqual([])
    expect(out.people_total).toBe(0)
  })

  it('type=people：仍呼叫 api_search 驗證 q，回傳的 posts／communities 以 SQL 端為準', async () => {
    vi.mocked(callRpc).mockImplementation(async (fn) =>
      fn === 'api_search'
        ? { posts: [], posts_total: 0, communities: [], communities_total: 0 }
        : { me, items: [cand(oneWay(5))] },
    )
    const out = await discoverSupabase.searchAll({ q: 'py', type: 'people' })
    expect(callRpc).toHaveBeenCalledWith('api_search', { p_query: { q: 'py', type: 'people', limit: 6 } })
    expect(out).toMatchObject({ people_total: 1, posts: [], posts_total: 0, communities: [], communities_total: 0 })
  })

  it('q 不合法 → api_search 的 422 往外丟', async () => {
    vi.mocked(callRpc).mockImplementation(async (fn) => {
      if (fn === 'api_search') throw new ApiError(422, 'validation_error', '輸入資料格式錯誤')
      return { me, items: [] }
    })
    await expect(discoverSupabase.searchAll({ q: '' })).rejects.toMatchObject({ status: 422, code: 'validation_error' })
  })
})

describe('discoverSupabase.getTopicStats／getPublicPeers', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset()
  })

  it('getTopicStats → api_get_topic_stats（不帶參數）', async () => {
    const stats = [{ topic: 'course', people_count: 1, post_count: 2 }]
    vi.mocked(callRpc).mockResolvedValue(stats)
    await expect(discoverSupabase.getTopicStats()).resolves.toEqual(stats)
    expect(callRpc).toHaveBeenCalledWith('api_get_topic_stats')
  })

  it('getPublicPeers → api_get_public_peers(p_limit)', async () => {
    const peers = { total_users: 3, peers: [] }
    vi.mocked(callRpc).mockResolvedValue(peers)
    await expect(discoverSupabase.getPublicPeers(5)).resolves.toEqual(peers)
    expect(callRpc).toHaveBeenCalledWith('api_get_public_peers', { p_limit: 5 })
    await discoverSupabase.getPublicPeers()
    expect(callRpc).toHaveBeenLastCalledWith('api_get_public_peers', { p_limit: undefined })
  })
})
