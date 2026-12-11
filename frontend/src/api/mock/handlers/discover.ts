// 探索、搜尋、媒合 handlers（spec §7.5、§10.4、§5.11）。
import type { DiscoverApi } from '@/api/contracts'
import type {
  MatchInfo,
  PeopleQuery,
  PublicPeers,
  SearchResults,
  TagCategory,
  TimeSlot,
  TopicStat,
  UserCard,
} from '@/api/types'
import { EXPLORE_TOPICS } from '@/constants'
import { requireMe } from '../context'
import { getDb } from '../db'
import { compareRecommendations, makeFallbackMatch, scorePair } from '../logic/matching'
import { postMatchesTopic, userMatchesTopic, type TopicTag } from '../logic/topics'
import type { CommunityRow, MockDb, PostRow, UserRow } from '../schema'
import { fail, paginate, read } from '../respond'
import {
  blockedIdsFor,
  headlineTag,
  isConnected,
  pendingInvitationBetween,
  profileCompleted,
  tagRef,
} from '../serializers/base'
import { communitySummary, postSummary } from '../serializers/content'
import { matchProfile, userCard } from '../serializers/people'

// §7.5 / §10.4 上下限
const RECOMMEND_DEFAULT = 12
const RECOMMEND_MAX = 30
const MIN_RECOMMEND_SCORE = 2
const PEERS_DEFAULT = 40
const PEERS_MAX = 60
const SEARCH_DEFAULT = 6
const SEARCH_MAX = 20
const SEARCH_Q_MAX = 50

interface PersonHit {
  user: UserRow
  match: MatchInfo
}

function clampInt(n: number | undefined, fallback: number, lo: number, hi: number): number {
  const v = n === undefined || !Number.isFinite(n) ? fallback : Math.floor(n)
  return Math.min(hi, Math.max(lo, v))
}

// created_at 新→舊，同時間依 id 遞減
function newestFirst<T extends { created_at: string; id: number }>(a: T, b: T): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return b.id - a.id
}

// 候選人：active、排除自己與雙向封鎖者（§7.5 共同規則）
function visibleUsers(db: MockDb, meId: number): UserRow[] {
  const hidden = blockedIdsFor(db, meId)
  return db.users.filter((u) => u.is_active && u.id !== meId && !hidden.has(u.id))
}

function userTopicTags(db: MockDb, userId: number): TopicTag[] {
  return db.user_tags
    .filter((ut) => ut.user_id === userId)
    .map((ut) => {
      const t = tagRef(db, ut.tag_id)
      return { category: t.category, kind: ut.kind, name: t.name }
    })
}

function postTagNames(db: MockDb, postId: number): string[] {
  return db.post_tags.filter((pt) => pt.post_id === postId).map((pt) => tagRef(db, pt.tag_id).name)
}

function postTagCategories(db: MockDb, postId: number): TagCategory[] {
  return db.post_tags.filter((pt) => pt.post_id === postId).map((pt) => tagRef(db, pt.tag_id).category)
}

function communityTagNames(db: MockDb, communityId: number): string[] {
  return db.community_tags
    .filter((ct) => ct.community_id === communityId)
    .map((ct) => tagRef(db, ct.tag_id).name)
}

function memberCount(db: MockDb, communityId: number): number {
  return db.community_members.filter((m) => m.community_id === communityId).length
}

// §7.5 slot：time_slots 含此值，或對方含 flexible；slot=flexible 時只比對 flexible
function slotMatches(slots: TimeSlot[], slot: TimeSlot): boolean {
  if (slot === 'flexible') return slots.includes('flexible')
  return slots.includes(slot) || slots.includes('flexible')
}

// 標籤名稱比對：忽略大小寫與前後空白（兩邊都正規化）
function sameTagName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

function passesPeopleFilters(user: UserRow, tags: TopicTag[], query: PeopleQuery): boolean {
  const q = query.q?.trim().toLowerCase()
  if (q) {
    const inProfile = [user.nickname, user.username, user.school, user.department, user.bio].some((s) =>
      s.toLowerCase().includes(q),
    )
    const inTags = tags.some((t) => t.name.toLowerCase().includes(q))
    if (!inProfile && !inTags) return false
  }
  if (query.course) {
    const course = query.course
    if (!tags.some((t) => t.kind === 'have' && t.category === 'course' && sameTagName(t.name, course))) return false
  }
  if (query.skill) {
    const skill = query.skill
    if (!tags.some((t) => t.kind === 'have' && t.category === 'skill' && sameTagName(t.name, skill))) return false
  }
  if (query.interest) {
    const interest = query.interest
    const ok = tags.some(
      (t) => t.kind === 'have' && (t.category === 'interest' || t.category === 'sport') && sameTagName(t.name, interest),
    )
    if (!ok) return false
  }
  if (query.language) {
    const language = query.language
    if (!tags.some((t) => t.kind === 'have' && t.category === 'language' && sameTagName(t.name, language))) return false
  }
  if (query.need) {
    const need = query.need
    if (!tags.some((t) => t.category === 'need' && sameTagName(t.name, need))) return false
  }
  if (query.school && !user.school.toLowerCase().includes(query.school.toLowerCase())) return false
  if (query.department && !user.department.toLowerCase().includes(query.department.toLowerCase())) return false
  if (query.grade && user.grade !== query.grade) return false
  if (query.mode && !user.collab_modes.includes(query.mode)) return false
  if (query.slot && !slotMatches(user.time_slots, query.slot)) return false
  if (query.topic && !userMatchesTopic(query.topic, tags)) return false
  return true
}

// 人物搜尋的結果（已過濾、已計分、已排序）；sort=match 依 score 遞減、同分 id 遞減；newest 依 created_at 遞減
function peopleHits(db: MockDb, meId: number, query: PeopleQuery): PersonHit[] {
  const me = matchProfile(db, meId)
  const hits: PersonHit[] = []
  for (const user of visibleUsers(db, meId)) {
    if (!passesPeopleFilters(user, userTopicTags(db, user.id), query)) continue
    hits.push({ user, match: scorePair(me, matchProfile(db, user.id)) })
  }
  if (query.sort === 'newest') return hits.sort((a, b) => newestFirst(a.user, b.user))
  return hits.sort((a, b) => b.match.score - a.match.score || b.user.id - a.user.id)
}

// §10.4 推薦：排除自己、封鎖、已連結、pending；score ≥ 2；不足時以新註冊的完整資料者補位
function recommendationsFor(db: MockDb, meId: number, limit: number): UserCard[] {
  const me = matchProfile(db, meId)
  const candidates = visibleUsers(db, meId).filter(
    (u) => !isConnected(db, meId, u.id) && !pendingInvitationBetween(db, meId, u.id),
  )
  const ranked = candidates
    .map((u) => ({ user_id: u.id, match: scorePair(me, matchProfile(db, u.id)) }))
    .filter((r) => r.match.score >= MIN_RECOMMEND_SCORE)
    .sort(compareRecommendations)
  const picked = ranked.slice(0, limit)

  const matches = new Map<number, MatchInfo>(picked.map((r) => [r.user_id, r.match]))
  const ids = picked.map((r) => r.user_id)
  if (ids.length < limit) {
    const taken = new Set(ids)
    const fill = candidates
      .filter((u) => !taken.has(u.id) && profileCompleted(db, u.id))
      .sort(newestFirst)
      .slice(0, limit - ids.length)
    for (const u of fill) {
      matches.set(u.id, makeFallbackMatch())
      ids.push(u.id)
    }
  }
  return ids.map((id) => userCard(db, meId, id, matches.get(id) ?? null))
}

// 搜尋字串：trim 後 1–50 字（以 code point 計）；違反 → 422 validation_error
function normalizeSearchQuery(raw: string): string {
  const q = raw.trim()
  const len = Array.from(q).length
  if (len < 1 || len > SEARCH_Q_MAX) fail(422, 'validation_error', '輸入資料格式錯誤')
  return q.toLowerCase()
}

function postHits(db: MockDb, needle: string): PostRow[] {
  return db.posts
    .filter(
      (p) =>
        p.title.toLowerCase().includes(needle) ||
        p.body.toLowerCase().includes(needle) ||
        postTagNames(db, p.id).some((n) => n.toLowerCase().includes(needle)),
    )
    .sort(newestFirst)
}

// 社群依成員數遞減；同數依 id 遞減
function communityHits(db: MockDb, needle: string): CommunityRow[] {
  return db.communities
    .filter(
      (c) =>
        c.name.toLowerCase().includes(needle) ||
        c.description.toLowerCase().includes(needle) ||
        communityTagNames(db, c.id).some((n) => n.toLowerCase().includes(needle)),
    )
    .sort((a, b) => memberCount(db, b.id) - memberCount(db, a.id) || b.id - a.id)
}

export const discoverMock: DiscoverApi = {
  getRecommendations(limit?: number): Promise<UserCard[]> {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      return recommendationsFor(db, meId, clampInt(limit, RECOMMEND_DEFAULT, 1, RECOMMEND_MAX))
    })
  },

  searchPeople(q: PeopleQuery) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const hits = peopleHits(db, meId, q)
      const page = paginate(hits, q.page, q.page_size)
      return { ...page, items: page.items.map((h) => userCard(db, meId, h.user.id, h.match)) }
    })
  },

  searchAll(p: { q: string; type?: 'all' | 'people' | 'posts' | 'communities'; limit?: number }): Promise<SearchResults> {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const type = p.type ?? 'all'
      const limit = clampInt(p.limit, SEARCH_DEFAULT, 1, SEARCH_MAX)
      const needle = normalizeSearchQuery(p.q)

      const people = type === 'all' || type === 'people' ? peopleHits(db, meId, { q: needle, sort: 'match' }) : []
      const posts = type === 'all' || type === 'posts' ? postHits(db, needle) : []
      const communities = type === 'all' || type === 'communities' ? communityHits(db, needle) : []

      const results: SearchResults = {
        people: people.slice(0, limit).map((h) => userCard(db, meId, h.user.id, h.match)),
        people_total: people.length,
        posts: posts.slice(0, limit).map((row) => postSummary(db, meId, row)),
        posts_total: posts.length,
        communities: communities.slice(0, limit).map((row) => communitySummary(db, meId, row)),
        communities_total: communities.length,
      }
      return results
    })
  },

  getTopicStats(): Promise<TopicStat[]> {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const visible = visibleUsers(db, meId)
      return EXPLORE_TOPICS.map(({ key }) => ({
        topic: key,
        people_count: visible.filter((u) => userMatchesTopic(key, userTopicTags(db, u.id))).length,
        post_count: db.posts.filter((post) =>
          postMatchesTopic(key, { category: post.category, tagCategories: postTagCategories(db, post.id) }),
        ).length,
      }))
    })
  },

  // 公開端點：不需登入，不呼叫 requireMe()
  getPublicPeers(limit?: number): Promise<PublicPeers> {
    return read(() => {
      const db = getDb()
      const max = clampInt(limit, PEERS_DEFAULT, 1, PEERS_MAX)
      const active = db.users.filter((u) => u.is_active)
      const peers = active
        .filter((u) => profileCompleted(db, u.id))
        .sort(newestFirst)
        .slice(0, max)
        .map((u) => ({
          id: u.id,
          nickname: u.nickname,
          avatar_url: u.avatar_url,
          headline_tag: headlineTag(db, u.id),
        }))
      return { total_users: active.length, peers }
    })
  },
}
