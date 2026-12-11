// 內容 serializer：論壇、社群、社群內容、活動、行事曆、交流紀錄、計數（spec §7.8–§7.12、§12.9.3）。
// 只讀 db；所有衍生欄位（counts、is_full、going_preview、progress、my_rsvp…）在這裡即時計算。
import type {
  Announcement,
  CalendarItem,
  Comment,
  CommunityDetail,
  CommunityMessage,
  CommunityRef,
  CommunitySummary,
  Counters,
  DateTimeStr,
  EventDetail,
  EventRef,
  EventSummary,
  ExchangeRecord,
  Goal,
  GoalItem,
  JoinRequest,
  Member,
  MemberRole,
  PostDetail,
  PostSummary,
  RsvpStatus,
  TagRef,
} from '@/api/types'
import { nowStr } from '../clock'
import { eventDerived } from '../logic/events'
import { goalProgress, myProgress } from '../logic/goals'
import type {
  CalendarEntryRow,
  CommunityAnnouncementRow,
  CommunityJoinRequestRow,
  CommunityMemberRow,
  CommunityMessageRow,
  CommunityRow,
  EventRow,
  EventRsvpRow,
  ExchangeRecordRow,
  MockDb,
  PostCommentRow,
  PostRow,
} from '../schema'
import { tagRef, userSummary } from './base'

// ---------- 小工具 ----------

/** 去除換行後取前 n 個「字」（以 code point 計，避免切斷 emoji）；超過時加「…」（僅貼文 excerpt）。 */
function flatten(text: string): string {
  return text.replace(/[\r\n]+/g, '')
}

function postExcerpt(body: string): string {
  const chars = Array.from(flatten(body))
  return chars.length > 120 ? `${chars.slice(0, 120).join('')}…` : chars.join('')
}

function communityExcerpt(description: string): string {
  return Array.from(flatten(description)).slice(0, 80).join('')
}

function requireCommunity(db: MockDb, id: number): CommunityRow {
  const c = db.communities.find((x) => x.id === id)
  if (!c) throw new Error(`mock: 找不到社群 ${id}`)
  return c
}

function communityRef(db: MockDb, id: number): CommunityRef {
  const c = requireCommunity(db, id)
  return { id: c.id, name: c.name }
}

function eventRef(db: MockDb, id: number): EventRef | null {
  const e = db.events.find((x) => x.id === id)
  return e ? { id: e.id, title: e.title } : null
}

function byCreatedThenId<T extends { created_at: DateTimeStr; id: number }>(a: T, b: T): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1
  return a.id - b.id
}

function roleOf(db: MockDb, communityId: number, userId: number): MemberRole | null {
  return db.community_members.find((m) => m.community_id === communityId && m.user_id === userId)?.role ?? null
}

function isStaff(role: MemberRole | null): boolean {
  return role === 'owner' || role === 'admin'
}

const ROLE_RANK: Record<MemberRole, number> = { owner: 0, admin: 1, member: 2 }

/** 成員列表排序：owner→admin→member，再依加入時間、id（spec §7.9）。 */
function sortedMembers(db: MockDb, communityId: number): CommunityMemberRow[] {
  return db.community_members
    .filter((m) => m.community_id === communityId)
    .sort((a, b) => {
      const r = ROLE_RANK[a.role] - ROLE_RANK[b.role]
      if (r !== 0) return r
      if (a.joined_at !== b.joined_at) return a.joined_at < b.joined_at ? -1 : 1
      return a.id - b.id
    })
}

/** 社群頭像堆疊：owner 優先，其餘依加入時間（spec §9 member_preview 註解）。 */
function memberPreviewRows(db: MockDb, communityId: number): CommunityMemberRow[] {
  const all = db.community_members.filter((m) => m.community_id === communityId)
  const owner = all.filter((m) => m.role === 'owner')
  const rest = all
    .filter((m) => m.role !== 'owner')
    .sort((a, b) => (a.joined_at !== b.joined_at ? (a.joined_at < b.joined_at ? -1 : 1) : a.id - b.id))
  return [...owner, ...rest].slice(0, 5)
}

function hasPendingRequest(
  db: MockDb,
  communityId: number,
  userId: number,
  direction: 'request' | 'invite',
): boolean {
  return db.community_join_requests.some(
    (r) =>
      r.community_id === communityId &&
      r.user_id === userId &&
      r.direction === direction &&
      r.status === 'pending',
  )
}

function postTagRefs(db: MockDb, postId: number): TagRef[] {
  return db.post_tags.filter((pt) => pt.post_id === postId).map((pt) => tagRef(db, pt.tag_id))
}

function communityTagRefs(db: MockDb, communityId: number): TagRef[] {
  return db.community_tags.filter((ct) => ct.community_id === communityId).map((ct) => tagRef(db, ct.tag_id))
}

function eventTagRefs(db: MockDb, eventId: number): TagRef[] {
  return db.event_tags.filter((et) => et.event_id === eventId).map((et) => tagRef(db, et.tag_id))
}

// ---------- 論壇 §7.8 ----------

export function postSummary(db: MockDb, meId: number, row: PostRow): PostSummary {
  const likes = db.post_likes.filter((l) => l.post_id === row.id)
  return {
    id: row.id,
    author: userSummary(db, row.author_id),
    category: row.category,
    subcategory: row.subcategory,
    title: row.title,
    excerpt: postExcerpt(row.body),
    need_type: row.need_type,
    mode: row.mode,
    time_slots: [...row.time_slots],
    headcount: row.headcount,
    recruit_status: row.recruit_status,
    image_url: row.image_url,
    tags: postTagRefs(db, row.id),
    like_count: likes.length,
    comment_count: db.post_comments.filter((c) => c.post_id === row.id).length,
    liked_by_me: likes.some((l) => l.user_id === meId),
    saved_by_me: db.saved_posts.some((s) => s.post_id === row.id && s.user_id === meId),
    created_at: row.created_at,
  }
}

export function postDetail(db: MockDb, meId: number, row: PostRow): PostDetail {
  return {
    ...postSummary(db, meId, row),
    body: row.body,
    updated_at: row.updated_at,
  }
}

function commentOf(db: MockDb, row: PostCommentRow, replies: Comment[]): Comment {
  return {
    id: row.id,
    post_id: row.post_id,
    author: userSummary(db, row.author_id),
    parent_id: row.parent_id,
    body: row.body,
    created_at: row.created_at,
    replies,
  }
}

/** 一層回覆樹：頂層與各自的回覆都依 created_at 舊→新（spec §7.8）。 */
export function comments(db: MockDb, postId: number): Comment[] {
  const rows = db.post_comments.filter((c) => c.post_id === postId).sort(byCreatedThenId)
  return rows
    .filter((r) => r.parent_id === null)
    .map((top) => {
      const replies = rows
        .filter((r) => r.parent_id === top.id)
        .map((r) => commentOf(db, r, []))
      return commentOf(db, top, replies)
    })
}

// ---------- 社群 §7.9 ----------

export function communitySummary(db: MockDb, meId: number, row: CommunityRow): CommunitySummary {
  const members = sortedMembers(db, row.id)
  return {
    id: row.id,
    name: row.name,
    avatar_url: row.avatar_url,
    category: row.category,
    excerpt: communityExcerpt(row.description),
    visibility: row.visibility,
    member_count: members.length,
    max_members: row.max_members,
    tags: communityTagRefs(db, row.id),
    member_preview: memberPreviewRows(db, row.id).map((m) => userSummary(db, m.user_id)),
    my_role: roleOf(db, row.id, meId),
    my_request_status: hasPendingRequest(db, row.id, meId, 'request') ? 'pending' : null,
    created_at: row.created_at,
  }
}

export function communityDetail(db: MockDb, meId: number, row: CommunityRow): CommunityDetail {
  const role = roleOf(db, row.id, meId)
  return {
    ...communitySummary(db, meId, row),
    description: row.description,
    goal_text: row.goal_text,
    creator: userSummary(db, row.creator_id),
    invite_code: isStaff(role) ? row.invite_code : null,
    has_pending_invite: hasPendingRequest(db, row.id, meId, 'invite'),
  }
}

export function member(db: MockDb, row: CommunityMemberRow): Member {
  return {
    user: userSummary(db, row.user_id),
    role: row.role,
    joined_at: row.joined_at,
  }
}

export function joinRequest(db: MockDb, row: CommunityJoinRequestRow): JoinRequest {
  return {
    id: row.id,
    community: communityRef(db, row.community_id),
    user: userSummary(db, row.user_id),
    direction: row.direction,
    message: row.message,
    status: row.status,
    created_at: row.created_at,
  }
}

export function announcement(db: MockDb, row: CommunityAnnouncementRow): Announcement {
  return {
    id: row.id,
    community_id: row.community_id,
    author: userSummary(db, row.author_id),
    title: row.title,
    body: row.body,
    is_pinned: row.is_pinned,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export function communityMessage(db: MockDb, row: CommunityMessageRow): CommunityMessage {
  return {
    id: row.id,
    community_id: row.community_id,
    sender: userSummary(db, row.sender_id),
    body: row.body,
    created_at: row.created_at,
  }
}

/** 社群目標（spec §7.10）：progress＝Σ完成人數 ÷ (項目數 × 成員數)；完成人數只算目前仍是成員者。 */
export function goal(db: MockDb, meId: number, goalId: number): Goal {
  const g = db.community_goals.find((x) => x.id === goalId)
  if (!g) throw new Error(`mock: 找不到目標 ${goalId}`)
  const currentMembers = new Set(
    db.community_members.filter((m) => m.community_id === g.community_id).map((m) => m.user_id),
  )
  const items = db.goal_items
    .filter((i) => i.goal_id === g.id)
    .sort((a, b) => (a.position !== b.position ? a.position - b.position : a.id - b.id))
  const itemViews: GoalItem[] = items.map((it) => {
    const done = db.goal_item_completions.filter((c) => c.item_id === it.id)
    return {
      id: it.id,
      title: it.title,
      position: it.position,
      completed_count: done.filter((c) => currentMembers.has(c.user_id)).length,
      completed_by_me: done.some((c) => c.user_id === meId),
    }
  })
  const memberCount = currentMembers.size
  const myDone = itemViews.filter((i) => i.completed_by_me).length
  return {
    id: g.id,
    community_id: g.community_id,
    title: g.title,
    description: g.description,
    due_date: g.due_date,
    created_by: userSummary(db, g.created_by),
    created_at: g.created_at,
    items: itemViews,
    member_count: memberCount,
    progress: goalProgress(
      itemViews.map((i) => i.completed_count),
      memberCount,
    ),
    my_progress: myProgress(myDone, items.length),
  }
}

// ---------- 活動 §7.11 ----------

/** 報名中（going）的人，主辦人永遠排第一（若主辦人沒有 rsvp 列也視為 going），其餘依 updated_at、user_id 舊→新。 */
function goingUserIds(db: MockDb, e: EventRow): number[] {
  const rsvps = db.event_rsvps.filter((r) => r.event_id === e.id)
  const hostRow = rsvps.find((r) => r.user_id === e.host_id)
  const hostGoing = hostRow === undefined || hostRow.status === 'going'
  const others = rsvps
    .filter((r) => r.status === 'going' && r.user_id !== e.host_id)
    .sort(byRsvpTime)
    .map((r) => r.user_id)
  return hostGoing ? [e.host_id, ...others] : others
}

function maybeUserIds(db: MockDb, e: EventRow): number[] {
  return db.event_rsvps
    .filter((r) => r.event_id === e.id && r.status === 'maybe')
    .sort(byRsvpTime)
    .map((r) => r.user_id)
}

function byRsvpTime(a: EventRsvpRow, b: EventRsvpRow): number {
  if (a.updated_at !== b.updated_at) return a.updated_at < b.updated_at ? -1 : 1
  return a.user_id - b.user_id
}

/** 我的 RSVP；主辦人沒有 rsvp 列時視為 going。 */
function myRsvpOf(db: MockDb, e: EventRow, meId: number): RsvpStatus | null {
  const r = db.event_rsvps.find((x) => x.event_id === e.id && x.user_id === meId)
  if (r) return r.status
  return e.host_id === meId ? 'going' : null
}

/** 可編輯：主辦人，或該活動所屬社群的 owner／admin（spec §7.11）。 */
function canEditEvent(db: MockDb, e: EventRow, meId: number): boolean {
  if (e.host_id === meId) return true
  return e.community_id !== null && isStaff(roleOf(db, e.community_id, meId))
}

export function eventSummary(db: MockDb, meId: number, row: EventRow): EventSummary {
  const going = goingUserIds(db, row)
  const derived = eventDerived(
    {
      capacity: row.capacity,
      going_count: going.length,
      status: row.status,
      start_at: row.start_at,
      rsvp_deadline: row.rsvp_deadline,
    },
    nowStr(),
  )
  return {
    id: row.id,
    title: row.title,
    event_type: row.event_type,
    start_at: row.start_at,
    end_at: row.end_at,
    location: row.location,
    online_url: row.online_url,
    cover_url: row.cover_url,
    capacity: row.capacity,
    going_count: going.length,
    remaining: derived.remaining,
    is_full: derived.is_full,
    rsvp_deadline: row.rsvp_deadline,
    rsvp_open: derived.rsvp_open,
    status: row.status,
    host: userSummary(db, row.host_id),
    community: row.community_id === null ? null : communityRef(db, row.community_id),
    tags: eventTagRefs(db, row.id),
    going_preview: going.slice(0, 5).map((uid) => userSummary(db, uid)),
    my_rsvp: myRsvpOf(db, row, meId),
  }
}

export function eventDetail(db: MockDb, meId: number, row: EventRow): EventDetail {
  return {
    ...eventSummary(db, meId, row),
    description: row.description,
    attendees_going: goingUserIds(db, row).map((uid) => userSummary(db, uid)),
    attendees_maybe: maybeUserIds(db, row).map((uid) => userSummary(db, uid)),
    can_edit: canEditEvent(db, row, meId),
  }
}

// ---------- 行事曆 §7.12 ----------

export function calendarItemFromEvent(db: MockDb, meId: number, row: EventRow): CalendarItem {
  return {
    source: 'event',
    id: row.id,
    title: row.title,
    start_at: row.start_at,
    end_at: row.end_at,
    location: row.location,
    online_url: row.online_url,
    community: row.community_id === null ? null : communityRef(db, row.community_id),
    event_type: row.event_type,
    kind: null,
    rsvp_status: myRsvpOf(db, row, meId),
    is_host: row.host_id === meId,
    tags: eventTagRefs(db, row.id),
    partner: null,
    note: '',
  }
}

export function calendarItemFromEntry(db: MockDb, row: CalendarEntryRow): CalendarItem {
  return {
    source: 'entry',
    id: row.id,
    title: row.title,
    start_at: row.start_at,
    end_at: row.end_at,
    location: row.location,
    online_url: '',
    community: null,
    event_type: null,
    kind: row.kind,
    rsvp_status: null,
    is_host: false,
    tags: [],
    partner: row.partner_id === null ? null : userSummary(db, row.partner_id),
    note: row.note,
  }
}

/**
 * 我的行事曆全部項目（不含範圍過濾，範圍由 handler 處理）：
 * (a) 我主辦、或 RSVP 為 going／maybe 的 active 活動；(b) 我的 calendar_entries。依 start_at 舊→新。
 * 注意：maybe 會出現在行事曆，但 isCommitment 為 false（logic/conflicts）。
 */
export function calendarItemsFor(db: MockDb, meId: number): CalendarItem[] {
  const events = db.events
    .filter((e) => e.status === 'active')
    .filter((e) => {
      if (e.host_id === meId) return true
      const s = myRsvpOf(db, e, meId)
      return s === 'going' || s === 'maybe'
    })
    .map((e) => calendarItemFromEvent(db, meId, e))
  const entries = db.calendar_entries
    .filter((c) => c.user_id === meId)
    .map((c) => calendarItemFromEntry(db, c))
  return [...events, ...entries].sort((a, b) =>
    a.start_at < b.start_at ? -1 : a.start_at > b.start_at ? 1 : 0,
  )
}

// ---------- 權限與交流紀錄 ----------

/** V 權限（spec §7.10）：公開社群任何登入者；私密社群限成員。社群不存在回 false。 */
export function canViewCommunityContent(db: MockDb, meId: number, communityId: number): boolean {
  const c = db.communities.find((x) => x.id === communityId)
  if (!c) return false
  return c.visibility === 'public' || roleOf(db, communityId, meId) !== null
}

/** 交流紀錄（spec §9 ExchangeRecord.partner）：我記錄的→partner；別人記錄我→記錄者本人。 */
export function exchangeRecord(db: MockDb, meId: number, row: ExchangeRecordRow): ExchangeRecord {
  const recordedByMe = row.user_id === meId
  const partnerId = recordedByMe ? row.partner_id : row.user_id
  return {
    id: row.id,
    title: row.title,
    happened_at: row.happened_at,
    note: row.note,
    partner: partnerId === null ? null : userSummary(db, partnerId),
    event: row.event_id === null ? null : eventRef(db, row.event_id),
    recorded_by_me: recordedByMe,
  }
}

// ---------- 計數 §7.12 ----------

export function counters(db: MockDb, meId: number): Counters {
  return {
    unread_messages: db.messages.filter((m) => m.receiver_id === meId && m.read_at === null).length,
    pending_invitations: db.invitations.filter((i) => i.receiver_id === meId && i.status === 'pending').length,
    pending_community_invites: db.community_join_requests.filter(
      (r) => r.user_id === meId && r.direction === 'invite' && r.status === 'pending',
    ).length,
    pending_join_requests: db.community_join_requests.filter(
      (r) =>
        r.direction === 'request' &&
        r.status === 'pending' &&
        isStaff(roleOf(db, r.community_id, meId)),
    ).length,
  }
}
