// 探索、搜尋、媒合（backend plan T11、§1.4）：候選集與篩選在 SQL（api_match_candidates），
// 計分、門檻、排序、補位、分頁在 client，沿用 mock/logic/matching.ts。
import type { DiscoverApi } from '../contracts'
import { compareRecommendations, makeFallbackMatch, scorePair, type MatchProfile } from '../mock/logic/matching'
import type {
  MatchInfo,
  PeopleQuery,
  PublicPeers,
  SearchResults,
  TagCategory,
  TagRef,
  TopicStat,
  UserCard,
} from '../types'
import { callRpc } from './rpc'

// §7.5 / §10.4 上下限（同 mock/handlers/discover.ts）
const RECOMMEND_DEFAULT = 12
const RECOMMEND_MAX = 30
const MIN_RECOMMEND_SCORE = 2
const SEARCH_DEFAULT = 6
const SEARCH_MAX = 20

interface Candidate {
  card: UserCard
  completed: boolean
  created_at: string
}
interface Candidates {
  me: UserCard
  items: Candidate[]
}
interface SearchOut {
  posts: SearchResults['posts']
  posts_total: number
  communities: SearchResults['communities']
  communities_total: number
}

function clampInt(n: number | undefined, fallback: number, lo: number, hi: number): number {
  const v = n === undefined || !Number.isFinite(n) ? fallback : Math.floor(n)
  return Math.min(hi, Math.max(lo, v))
}

// have＝have_tags ∪ trait_tags；want＝want_tags ∪ need_tags；依 category 分組，值為 tag_id → 名稱
function profileOf(card: UserCard): MatchProfile {
  const group = (...lists: TagRef[][]): MatchProfile['have'] => {
    const out: Partial<Record<TagCategory, Record<number, string>>> = {}
    for (const t of lists.flat()) (out[t.category] ??= {})[t.id] = t.name
    return out
  }
  return {
    user_id: card.id,
    have: group(card.have_tags, card.trait_tags),
    want: group(card.want_tags, card.need_tags),
    modes: [...card.collab_modes],
    slots: [...card.time_slots],
  }
}

// 只留 UserCard 的欄位（SQL 與 client 都不外洩額外 key），match 為新物件
function toCard(c: UserCard, match: MatchInfo | null): UserCard {
  return {
    id: c.id,
    username: c.username,
    nickname: c.nickname,
    avatar_url: c.avatar_url,
    school: c.school,
    department: c.department,
    grade: c.grade,
    have_tags: c.have_tags,
    want_tags: c.want_tags,
    trait_tags: c.trait_tags,
    need_tags: c.need_tags,
    collab_modes: c.collab_modes,
    time_slots: c.time_slots,
    match: match ? { score: match.score, two_way: match.two_way, reasons: [...match.reasons] } : null,
    is_saved: c.is_saved,
    connection_status: c.connection_status,
  }
}

// created_at 新→舊，同時間依 id 遞減
function newestFirst(a: { id: number; created_at: string }, b: { id: number; created_at: string }): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return b.id - a.id
}

function scored(data: Candidates): { cand: Candidate; match: MatchInfo }[] {
  const me = profileOf(data.me)
  return data.items.map((cand) => ({ cand, match: scorePair(me, profileOf(cand.card)) }))
}

export const discoverSupabase: DiscoverApi = {
  async getRecommendations(limit) {
    const max = clampInt(limit, RECOMMEND_DEFAULT, 1, RECOMMEND_MAX)
    const data = await callRpc<Candidates>('api_match_candidates', { p_query: { purpose: 'recommend' } })
    const all = scored(data)
    const ranked = all
      .filter((r) => r.match.score >= MIN_RECOMMEND_SCORE)
      .sort((a, b) => compareRecommendations({ user_id: a.cand.card.id, match: a.match }, { user_id: b.cand.card.id, match: b.match }))
      .slice(0, max)
    const out = ranked.map((r) => toCard(r.cand.card, r.match))
    if (out.length < max) {
      const taken = new Set(ranked.map((r) => r.cand.card.id))
      const fill = all
        .filter((r) => !taken.has(r.cand.card.id) && r.cand.completed)
        .sort((a, b) => newestFirst({ id: a.cand.card.id, created_at: a.cand.created_at }, { id: b.cand.card.id, created_at: b.cand.created_at }))
        .slice(0, max - out.length)
      for (const r of fill) out.push(toCard(r.cand.card, makeFallbackMatch()))
    }
    return out
  },

  async searchPeople(q: PeopleQuery) {
    const { sort, page, page_size, ...filters } = q
    const data = await callRpc<Candidates>('api_match_candidates', { p_query: { ...filters, purpose: 'search' } })
    const hits = scored(data)
    if (sort === 'newest') {
      hits.sort((a, b) => newestFirst({ id: a.cand.card.id, created_at: a.cand.created_at }, { id: b.cand.card.id, created_at: b.cand.created_at }))
    } else {
      hits.sort((a, b) => b.match.score - a.match.score || b.cand.card.id - a.cand.card.id)
    }
    // 與 mock respond.paginate 相同：page_size 夾 1–50（預設 20），page 至少 1
    const size = clampInt(page_size, 20, 1, 50)
    const p = Math.max(1, Number.isFinite(page) ? Math.floor(page as number) : 1)
    return {
      items: hits.slice((p - 1) * size, p * size).map((r) => toCard(r.cand.card, r.match)),
      total: hits.length,
      page: p,
      page_size: size,
    }
  },

  async searchAll(p) {
    const type = p.type ?? 'all'
    const limit = clampInt(p.limit, SEARCH_DEFAULT, 1, SEARCH_MAX)
    const wantPeople = type === 'all' || type === 'people'
    // api_search 負責驗證 q（1–50 字，否則 422），type 不是 all 時其他類別在 SQL 端回空
    const [rest, candidates] = await Promise.all([
      callRpc<SearchOut>('api_search', { p_query: { q: p.q, type, limit } }),
      wantPeople
        ? callRpc<Candidates>('api_match_candidates', { p_query: { purpose: 'search', q: p.q } })
        : Promise.resolve<Candidates | null>(null),
    ])
    const hits = candidates ? scored(candidates).sort((a, b) => b.match.score - a.match.score || b.cand.card.id - a.cand.card.id) : []
    return {
      people: hits.slice(0, limit).map((r) => toCard(r.cand.card, r.match)),
      people_total: hits.length,
      posts: rest.posts,
      posts_total: rest.posts_total,
      communities: rest.communities,
      communities_total: rest.communities_total,
    }
  },

  getTopicStats: () => callRpc<TopicStat[]>('api_get_topic_stats'),

  getPublicPeers: (limit) => callRpc<PublicPeers>('api_get_public_peers', { p_limit: limit }),
}
