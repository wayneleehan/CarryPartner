// 社群核心 handlers（spec §7.9、§5.9）：列表／推薦、建立／更新／刪除、加入／退出、成員與角色、入會申請、邀請、邀請碼。
import type { CommunitiesApi } from '@/api/contracts'
import type {
  CommunityCategory,
  CommunityCreateIn,
  CommunityQuery,
  CommunityUpdateIn,
  JoinIn,
  JoinRequest,
  MemberRole,
  RoleUpdateIn,
  TagCategory,
  TagInput,
} from '@/api/types'
import { nowStr } from '../clock'
import { requireMe } from '../context'
import { getDb, nextId } from '../db'
import { fail, paginate, read, write } from '../respond'
import type {
  CommunityJoinRequestRow,
  CommunityMemberRow,
  CommunityRow,
  MockDb,
  TagRow,
} from '../schema'
import { communityDetail, communitySummary, joinRequest, member } from '../serializers/content'

const COMMUNITY_CATEGORIES: readonly CommunityCategory[] = [
  'course',
  'skill',
  'interest',
  'project',
  'language',
  'sport',
]
// 社群標籤允許的類別（spec §4.6 community_tags）；不含 project
const COMMUNITY_TAG_CATEGORIES: readonly TagCategory[] = ['course', 'skill', 'sport', 'language', 'interest']
const MAX_TAGS = 10
const MAX_MEMBERS_MIN = 2
const MAX_MEMBERS_MAX = 500
const ROLE_RANK: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 }
const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

// ---------- 小工具 ----------

function removeWhere<T>(arr: T[], pred: (x: T) => boolean): void {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (pred(arr[i])) arr.splice(i, 1)
  }
}

function invalidInput(): never {
  fail(422, 'validation_error', '輸入資料格式錯誤')
}

function charLength(s: string): number {
  return Array.from(s).length
}

function community(db: MockDb, id: number): CommunityRow {
  const row = db.communities.find((c) => c.id === id)
  if (!row) fail(404, 'community_not_found', '找不到社群')
  return row
}

function membershipOf(db: MockDb, communityId: number, userId: number): CommunityMemberRow | undefined {
  return db.community_members.find((m) => m.community_id === communityId && m.user_id === userId)
}

function memberCountOf(db: MockDb, communityId: number): number {
  return db.community_members.filter((m) => m.community_id === communityId).length
}

function isFull(db: MockDb, c: CommunityRow): boolean {
  return memberCountOf(db, c.id) >= c.max_members
}

/** 需要成員身分（spec §7.0.3 require_member）。 */
function requireMemberRow(db: MockDb, communityId: number, userId: number): CommunityMemberRow {
  const row = membershipOf(db, communityId, userId)
  if (!row) fail(403, 'not_member', '僅限社群成員')
  return row
}

/** 需要 owner 或 admin（spec §7.0.3 require_admin）。 */
function requireStaffRow(db: MockDb, communityId: number, userId: number): CommunityMemberRow {
  const row = membershipOf(db, communityId, userId)
  if (!row || (row.role !== 'owner' && row.role !== 'admin')) fail(403, 'not_admin', '僅限社群管理員')
  return row
}

/** 只有 owner。 */
function requireOwnerRow(db: MockDb, communityId: number, userId: number): CommunityMemberRow {
  const row = membershipOf(db, communityId, userId)
  if (!row || row.role !== 'owner') fail(403, 'not_owner', '僅限社群建立者')
  return row
}

function insertMember(db: MockDb, communityId: number, userId: number, role: MemberRole = 'member'): void {
  db.community_members.push({
    id: nextId('community_members', db),
    community_id: communityId,
    user_id: userId,
    role,
    joined_at: nowStr(),
  })
}

/** 任一方向的 pending 申請／邀請（spec §4.6：同一 (community, user) 最多一筆 pending）。 */
function pendingAnyOf(db: MockDb, communityId: number, userId: number): CommunityJoinRequestRow | undefined {
  return db.community_join_requests.find(
    (r) => r.community_id === communityId && r.user_id === userId && r.status === 'pending',
  )
}

function pendingOfDirection(
  db: MockDb,
  communityId: number,
  userId: number,
  direction: 'request' | 'invite',
): CommunityJoinRequestRow | undefined {
  return db.community_join_requests.find(
    (r) =>
      r.community_id === communityId &&
      r.user_id === userId &&
      r.direction === direction &&
      r.status === 'pending',
  )
}

function resolveRow(
  row: CommunityJoinRequestRow,
  status: 'approved' | 'rejected',
  byUserId: number,
): void {
  row.status = status
  row.resolved_at = nowStr()
  row.resolved_by = byUserId
}

/**
 * 直接加入（invite／public／invite_code）共用：若我還有自己送出的 pending 申請，
 * 一併標為 approved，避免 pending_join_requests 計數殘留。
 */
function joinDirectly(db: MockDb, communityId: number, userId: number): void {
  const own = pendingOfDirection(db, communityId, userId, 'request')
  if (own) resolveRow(own, 'approved', userId)
  insertMember(db, communityId, userId)
}

/** 成員列表排序：owner→admin→member，再依加入時間、id（spec §7.9）。 */
function sortedMemberRows(db: MockDb, communityId: number): CommunityMemberRow[] {
  return db.community_members
    .filter((m) => m.community_id === communityId)
    .sort((a, b) => {
      const r = ROLE_RANK[a.role] - ROLE_RANK[b.role]
      if (r !== 0) return r
      if (a.joined_at !== b.joined_at) return a.joined_at < b.joined_at ? -1 : 1
      return a.id - b.id
    })
}

/** 列表預設排序（spec §3.4）：created_at 新→舊，同時間 id 遞減。 */
function byCreatedDesc(a: { created_at: string; id: number }, b: { created_at: string; id: number }): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return b.id - a.id
}

function randomInviteCode(): string {
  let code = ''
  for (let i = 0; i < 10; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]
  }
  return code
}

/** 產生不與既有社群重複的邀請碼（spec §4.6：10 字元 URL-safe）。 */
function newInviteCode(db: MockDb): string {
  let code: string
  do {
    code = randomInviteCode()
  } while (db.communities.some((c) => c.invite_code === code))
  return code
}

function findOrCreateTag(db: MockDb, name: string, category: TagCategory, createdBy: number): TagRow {
  const key = name.toLowerCase()
  const existing = db.tags.find((t) => t.category === category && t.name_key === key)
  if (existing) return existing
  const row: TagRow = {
    id: nextId('tags', db),
    name,
    name_key: key,
    category,
    is_preset: false,
    created_by: createdBy,
    created_at: nowStr(),
  }
  db.tags.push(row)
  return row
}

/** spec §7.0.3 resolve_tag_inputs：去重、驗證名稱與類別、上限 10 個。 */
function resolveTags(db: MockDb, items: TagInput[], createdBy: number): TagRow[] {
  const unique = new Map<string, { name: string; category: TagCategory }>()
  for (const item of items) {
    const name = item.name.trim()
    if (charLength(name) < 1 || charLength(name) > 40) {
      fail(422, 'invalid_tag_name', '標籤名稱需為 1–40 個字')
    }
    if (!COMMUNITY_TAG_CATEGORIES.includes(item.category)) {
      fail(422, 'invalid_tag_category', '標籤類別不合法')
    }
    const key = `${item.category}:${name.toLowerCase()}`
    if (!unique.has(key)) unique.set(key, { name, category: item.category })
  }
  if (unique.size > MAX_TAGS) fail(422, 'too_many_tags', '標籤最多 10 個')
  return [...unique.values()].map(({ name, category }) => findOrCreateTag(db, name, category, createdBy))
}

/** 欄位格式檢查（FastAPI 驗證層，先於業務規則）。 */
function checkFields(b: Partial<CommunityCreateIn>): void {
  if (b.name !== undefined) {
    const n = b.name.trim()
    if (charLength(n) < 1 || charLength(n) > 50) invalidInput()
  }
  if (b.category !== undefined && !COMMUNITY_CATEGORIES.includes(b.category)) invalidInput()
  if (b.description !== undefined && charLength(b.description) > 2000) invalidInput()
  if (b.goal_text !== undefined && charLength(b.goal_text) > 500) invalidInput()
  if (
    b.max_members !== undefined &&
    (!Number.isInteger(b.max_members) || b.max_members < MAX_MEMBERS_MIN || b.max_members > MAX_MEMBERS_MAX)
  ) {
    invalidInput()
  }
  if (b.visibility !== undefined && b.visibility !== 'public' && b.visibility !== 'private') invalidInput()
}

function checkCreateRequired(b: CommunityCreateIn): void {
  if (
    typeof b.name !== 'string' ||
    typeof b.category !== 'string' ||
    typeof b.description !== 'string' ||
    typeof b.max_members !== 'number' ||
    typeof b.visibility !== 'string' ||
    !Array.isArray(b.tags)
  ) {
    invalidInput()
  }
}

/** 刪除社群時的 cascade（spec §7.9）：成員、申請／邀請、公告、訊息、目標、活動（活動的 RSVP、標籤；交流紀錄的 event_id 置空）。 */
function cascadeDeleteCommunity(db: MockDb, communityId: number): void {
  const goalIds = new Set(db.community_goals.filter((g) => g.community_id === communityId).map((g) => g.id))
  const itemIds = new Set(db.goal_items.filter((i) => goalIds.has(i.goal_id)).map((i) => i.id))
  removeWhere(db.goal_item_completions, (c) => itemIds.has(c.item_id))
  removeWhere(db.goal_items, (i) => goalIds.has(i.goal_id))
  removeWhere(db.community_goals, (g) => g.community_id === communityId)

  const eventIds = new Set(db.events.filter((e) => e.community_id === communityId).map((e) => e.id))
  removeWhere(db.event_tags, (t) => eventIds.has(t.event_id))
  removeWhere(db.event_rsvps, (r) => eventIds.has(r.event_id))
  for (const rec of db.exchange_records) {
    if (rec.event_id !== null && eventIds.has(rec.event_id)) rec.event_id = null
  }
  removeWhere(db.events, (e) => e.community_id === communityId)

  removeWhere(db.community_messages, (m) => m.community_id === communityId)
  removeWhere(db.community_announcements, (a) => a.community_id === communityId)
  removeWhere(db.community_join_requests, (r) => r.community_id === communityId)
  removeWhere(db.community_members, (m) => m.community_id === communityId)
  removeWhere(db.community_tags, (t) => t.community_id === communityId)
  removeWhere(db.communities, (c) => c.id === communityId)
}

/** 申請審核共用：approve／reject。 */
function reviewRequest(
  communityId: number,
  requestId: number,
  action: 'approved' | 'rejected',
): Promise<JoinRequest> {
  return write(() => {
    const meId = requireMe().id
    const db = getDb()
    const c = community(db, communityId)
    requireStaffRow(db, communityId, meId)
    const row = db.community_join_requests.find((r) => r.id === requestId && r.community_id === communityId)
    if (!row) fail(404, 'request_not_found', '找不到此申請')
    if (row.direction !== 'request') fail(400, 'not_a_request', '這不是入會申請')
    if (row.status !== 'pending') fail(409, 'request_not_pending', '此申請已處理')
    if (action === 'approved' && !membershipOf(db, communityId, row.user_id) && isFull(db, c)) {
      fail(409, 'community_full', '社群人數已滿')
    }
    if (action === 'approved' && !membershipOf(db, communityId, row.user_id)) {
      insertMember(db, communityId, row.user_id)
    }
    resolveRow(row, action, meId)
    return joinRequest(db, row)
  })
}

/** 邀請回覆共用：accept／decline（只能處理給我的 pending 邀請）。 */
function respondInvite(requestId: number, action: 'approved' | 'rejected'): Promise<JoinRequest> {
  return write(() => {
    const meId = requireMe().id
    const db = getDb()
    const row = db.community_join_requests.find(
      (r) => r.id === requestId && r.user_id === meId && r.direction === 'invite',
    )
    if (!row) fail(404, 'request_not_found', '找不到此邀請')
    if (row.status !== 'pending') fail(409, 'request_not_pending', '此邀請已處理')
    if (action === 'approved') {
      const c = community(db, row.community_id)
      if (!membershipOf(db, c.id, meId)) {
        if (isFull(db, c)) fail(409, 'community_full', '社群人數已滿')
        insertMember(db, c.id, meId)
      }
    }
    resolveRow(row, action, meId)
    return joinRequest(db, row)
  })
}

// ---------- 推薦 ----------

interface Scored {
  row: CommunityRow
  score: number
  members: number
}

/**
 * §7.9 推薦計分：社群標籤與我的標籤（have＋want）交集數 ×2，加上社群 category 對應到我有的標籤類別 +1。
 * 排除已加入的社群；分數 >0 者依分數、成員數、id 遞減排序；不足 limit 時用成員數最多的公開社群補滿。
 */
function recommendFor(db: MockDb, meId: number, limit: number): CommunityRow[] {
  const myUserTags = db.user_tags.filter((t) => t.user_id === meId)
  const myAnyTagIds = new Set(myUserTags.map((t) => t.tag_id))
  const myHaveCategories = new Set<string>(
    myUserTags
      .filter((t) => t.kind === 'have')
      .map((t) => db.tags.find((tag) => tag.id === t.tag_id)?.category)
      .filter((cat): cat is TagCategory => cat !== undefined),
  )

  const notJoined = db.communities.filter((c) => !membershipOf(db, c.id, meId))
  const scored: Scored[] = notJoined
    .map((row) => {
      const tagIds = db.community_tags.filter((ct) => ct.community_id === row.id).map((ct) => ct.tag_id)
      const overlap = tagIds.filter((id) => myAnyTagIds.has(id)).length
      const bonus = myHaveCategories.has(row.category) ? 1 : 0
      return { row, score: overlap * 2 + bonus, members: memberCountOf(db, row.id) }
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => {
      if (a.score !== b.score) return b.score - a.score
      if (a.members !== b.members) return b.members - a.members
      return b.row.id - a.row.id
    })

  const picked = new Set(scored.map((s) => s.row.id))
  const filler = notJoined
    .filter((c) => c.visibility === 'public' && !picked.has(c.id))
    .map((row) => ({ row, members: memberCountOf(db, row.id) }))
    .sort((a, b) => (a.members !== b.members ? b.members - a.members : b.row.id - a.row.id))
    .map((f) => f.row)

  return [...scored.map((s) => s.row), ...filler].slice(0, limit)
}

// ---------- handlers ----------

export const communitiesMock: CommunitiesApi = {
  listCommunities(q: CommunityQuery) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const text = (q.q ?? '').trim().toLowerCase()
      const tagKey = (q.tag ?? '').trim().toLowerCase()
      const myMembership = (cid: number) => membershipOf(db, cid, meId)
      const tagKeysOf = (cid: number): string[] =>
        db.community_tags
          .filter((ct) => ct.community_id === cid)
          .map((ct) => db.tags.find((t) => t.id === ct.tag_id)?.name_key ?? '')

      let rows = db.communities.filter((c) => {
        if (text) {
          const hit =
            c.name.toLowerCase().includes(text) ||
            c.description.toLowerCase().includes(text) ||
            tagKeysOf(c.id).some((k) => k.includes(text))
          if (!hit) return false
        }
        if (q.category !== undefined && c.category !== q.category) return false
        if (tagKey && !tagKeysOf(c.id).includes(tagKey)) return false
        if (q.visibility !== undefined && c.visibility !== q.visibility) return false
        if (q.mine && !myMembership(c.id)) return false
        if (q.member_id !== undefined) {
          if (!membershipOf(db, c.id, q.member_id)) return false
          // 看別人時只回公開社群＋我也在的私密社群
          if (c.visibility === 'private' && !myMembership(c.id)) return false
        }
        return true
      })

      if (q.mine) {
        rows = rows.sort((a, b) => {
          const ma = myMembership(a.id)
          const mb = myMembership(b.id)
          const ja = ma?.joined_at ?? ''
          const jb = mb?.joined_at ?? ''
          if (ja !== jb) return ja < jb ? 1 : -1
          return (mb?.id ?? 0) - (ma?.id ?? 0)
        })
      } else if (q.sort === 'newest') {
        rows = rows.sort(byCreatedDesc)
      } else {
        rows = rows
          .map((row) => ({ row, members: memberCountOf(db, row.id) }))
          .sort((a, b) => (a.members !== b.members ? b.members - a.members : b.row.id - a.row.id))
          .map((x) => x.row)
      }

      const page = paginate(
        rows.map((row) => communitySummary(db, meId, row)),
        q.page,
        q.page_size,
      )
      return page
    })
  },

  getRecommendedCommunities(limit = 6) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const n = Math.min(50, Math.max(1, Math.floor(limit)))
      return recommendFor(db, meId, n).map((row) => communitySummary(db, meId, row))
    })
  },

  createCommunity(b: CommunityCreateIn) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      checkCreateRequired(b)
      checkFields(b)
      const tags = resolveTags(db, b.tags, meId)
      const now = nowStr()
      const row: CommunityRow = {
        id: nextId('communities', db),
        name: b.name.trim(),
        avatar_url: b.avatar_url ?? null,
        category: b.category,
        description: b.description,
        goal_text: b.goal_text ?? '',
        max_members: b.max_members,
        visibility: b.visibility,
        invite_code: newInviteCode(db),
        creator_id: meId,
        created_at: now,
        updated_at: now,
      }
      db.communities.push(row)
      for (const t of tags) {
        db.community_tags.push({ community_id: row.id, tag_id: t.id })
      }
      insertMember(db, row.id, meId, 'owner')
      return communityDetail(db, meId, row)
    })
  },

  getCommunity(id: number) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      return communityDetail(db, meId, community(db, id))
    })
  },

  updateCommunity(id: number, b: CommunityUpdateIn) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      checkFields(b)
      const row = community(db, id)
      requireStaffRow(db, id, meId)
      if (b.max_members !== undefined && b.max_members < memberCountOf(db, id)) {
        fail(409, 'max_below_members', '人數上限不可低於目前成員數')
      }
      const tags = b.tags !== undefined ? resolveTags(db, b.tags, meId) : null

      if (b.name !== undefined) row.name = b.name.trim()
      if (b.avatar_url !== undefined) row.avatar_url = b.avatar_url
      if (b.category !== undefined) row.category = b.category
      if (b.description !== undefined) row.description = b.description
      if (b.goal_text !== undefined) row.goal_text = b.goal_text
      if (b.max_members !== undefined) row.max_members = b.max_members
      if (b.visibility !== undefined) row.visibility = b.visibility
      if (tags) {
        removeWhere(db.community_tags, (ct) => ct.community_id === id)
        for (const t of tags) db.community_tags.push({ community_id: id, tag_id: t.id })
      }
      row.updated_at = nowStr()
      return communityDetail(db, meId, row)
    })
  },

  deleteCommunity(id: number) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      requireOwnerRow(db, id, meId)
      cascadeDeleteCommunity(db, id)
    })
  },

  joinCommunity(id: number, b: JoinIn) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      if (b.message !== undefined && charLength(b.message) > 300) invalidInput()
      const row = community(db, id)
      // §7.9 加入規則：依序判斷
      // 1. 已是成員 → already_member；人數已達上限 → community_full
      if (membershipOf(db, id, meId)) fail(409, 'already_member', '你已經是社群成員')
      if (isFull(db, row)) fail(409, 'community_full', '社群人數已滿')

      // 2. 有 pending invite → 直接加入
      const invite = pendingOfDirection(db, id, meId, 'invite')
      if (invite) {
        resolveRow(invite, 'approved', meId)
        joinDirectly(db, id, meId)
        return { status: 'joined' as const, community: communityDetail(db, meId, row) }
      }

      // 3. 公開社群 → 直接加入；4. 私密社群且邀請碼相符 → 直接加入
      if (row.visibility === 'public' || (b.invite_code !== undefined && b.invite_code === row.invite_code)) {
        joinDirectly(db, id, meId)
        return { status: 'joined' as const, community: communityDetail(db, meId, row) }
      }

      // 5. 私密社群其他情況 → 已有 pending request 則 request_pending，否則建立申請
      if (pendingOfDirection(db, id, meId, 'request')) fail(409, 'request_pending', '你已送出入會申請，請等待審核')
      db.community_join_requests.push({
        id: nextId('community_join_requests', db),
        community_id: id,
        user_id: meId,
        direction: 'request',
        invited_by: null,
        message: b.message ?? '',
        status: 'pending',
        created_at: nowStr(),
        resolved_at: null,
        resolved_by: null,
      })
      return { status: 'pending' as const, community: communityDetail(db, meId, row) }
    })
  },

  leaveCommunity(id: number) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      const row = requireMemberRow(db, id, meId)
      if (row.role === 'owner') fail(400, 'owner_cannot_leave', '社群建立者不能退出社群')
      removeWhere(db.community_members, (m) => m.id === row.id)
    })
  },

  listMembers(id: number) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      const row = community(db, id)
      if (row.visibility === 'private') requireMemberRow(db, id, meId)
      return sortedMemberRows(db, id).map((m) => member(db, m))
    })
  },

  updateMemberRole(id: number, userId: number, b: RoleUpdateIn) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      requireOwnerRow(db, id, meId)
      const target = membershipOf(db, id, userId)
      if (target?.role === 'owner') fail(400, 'cannot_change_owner', '不能變更建立者的角色')
      if (!target) fail(404, 'member_not_found', '找不到此成員')
      target.role = b.role
      return member(db, target)
    })
  },

  removeMember(id: number, userId: number) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      const actor = requireStaffRow(db, id, meId)
      const target = membershipOf(db, id, userId)
      if (!target) fail(404, 'member_not_found', '找不到此成員')
      // owner 永遠不可被移除（spec §7.9），先於 admin 權限判斷
      if (target.role === 'owner') fail(400, 'cannot_remove_owner', '不能移除社群建立者')
      // admin 只能移除一般成員；owner 可移除任何非 owner
      if (actor.role === 'admin' && target.role !== 'member') {
        fail(403, 'cannot_remove_admin', '管理員只能移除一般成員')
      }
      removeWhere(db.community_members, (m) => m.id === target.id)
    })
  },

  listJoinRequests(id: number) {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      requireStaffRow(db, id, meId)
      return db.community_join_requests
        .filter((r) => r.community_id === id && r.status === 'pending')
        .sort(byCreatedDesc)
        .map((r) => joinRequest(db, r))
    })
  },

  approveJoinRequest(id: number, requestId: number) {
    return reviewRequest(id, requestId, 'approved')
  },

  rejectJoinRequest(id: number, requestId: number) {
    return reviewRequest(id, requestId, 'rejected')
  },

  inviteMember(id: number, b) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      community(db, id)
      requireStaffRow(db, id, meId)
      const target = db.users.find((u) => u.id === b.user_id && u.is_active)
      if (!target) fail(404, 'user_not_found', '找不到使用者')
      if (membershipOf(db, id, target.id)) fail(409, 'already_member', '此人已是社群成員')
      if (pendingAnyOf(db, id, target.id)) fail(409, 'request_pending', '此人已有待處理的申請或邀請')
      const row: CommunityJoinRequestRow = {
        id: nextId('community_join_requests', db),
        community_id: id,
        user_id: target.id,
        direction: 'invite',
        invited_by: meId,
        message: '',
        status: 'pending',
        created_at: nowStr(),
        resolved_at: null,
        resolved_by: null,
      }
      db.community_join_requests.push(row)
      return joinRequest(db, row)
    })
  },

  regenerateInviteCode(id: number) {
    return write(() => {
      const meId = requireMe().id
      const db = getDb()
      const row = community(db, id)
      requireStaffRow(db, id, meId)
      row.invite_code = newInviteCode(db)
      row.updated_at = nowStr()
      return { invite_code: row.invite_code }
    })
  },

  listMyCommunityInvites() {
    return read(() => {
      const meId = requireMe().id
      const db = getDb()
      return db.community_join_requests
        .filter((r) => r.user_id === meId && r.direction === 'invite' && r.status === 'pending')
        .sort(byCreatedDesc)
        .map((r) => joinRequest(db, r))
    })
  },

  acceptCommunityInvite(requestId: number) {
    return respondInvite(requestId, 'approved')
  },

  declineCommunityInvite(requestId: number) {
    return respondInvite(requestId, 'rejected')
  },
}
