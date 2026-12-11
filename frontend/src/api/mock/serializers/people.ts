// 人物領域的 serializer（spec §7.1–§7.4、§7.6、§7.7）：db row → types.ts 回應型別。
// 只讀 db，不寫入；所有衍生欄位（connection_status、is_saved、match 以外的計數、unread_count、can_send…）在這裡即時計算。
import { BADGE_META, TAG_CATEGORY_ORDER } from '@/constants'
import type {
  BadgeSummary,
  BadgeType,
  Conversation,
  Connection,
  Invitation,
  Me,
  MatchInfo,
  Message,
  MyBadge,
  Profile,
  TagCategory,
  UserCard,
  UserTag,
  TagRef,
} from '@/api/types'
import type {
  BadgeRow,
  ConnectionRow,
  InvitationRow,
  MessageRow,
  MockDb,
  UserRow,
  UserTagRow,
} from '../schema'
import { isMockAdmin } from '../admins'
import type { MatchProfile } from '../logic/matching'
import {
  connectionStatus,
  isBlockedEitherWay,
  isConnected,
  pendingInvitationBetween,
  profileCompleted,
  tagCategory,
  tagRef,
  userSummary,
} from './base'

// Profile 上標籤的分組順序：§5.2 的 have 類別順序，需求標籤殿後
const TAG_SORT_ORDER: TagCategory[] = [...TAG_CATEGORY_ORDER, 'need']

function requireUserRow(db: MockDb, userId: number): UserRow {
  const u = db.users.find((x) => x.id === userId)
  if (!u) throw new Error(`mock: 找不到使用者 ${userId}`)
  return u
}

function userTagRowsOf(db: MockDb, userId: number): UserTagRow[] {
  return db.user_tags.filter((ut) => ut.user_id === userId)
}

// 依 tag_id 遞增取出符合條件的標籤（spec §7.0.4）
function tagRefsWhere(
  db: MockDb,
  rows: UserTagRow[],
  pick: (kind: UserTagRow['kind'], category: TagCategory) => boolean,
): TagRef[] {
  return rows
    .filter((r) => pick(r.kind, tagCategory(db, r.tag_id)))
    .sort((a, b) => a.tag_id - b.tag_id)
    .map((r) => tagRef(db, r.tag_id))
}

function copyMatch(m: MatchInfo): MatchInfo {
  return { score: m.score, two_way: m.two_way, reasons: [...m.reasons] }
}

// 最新在前：created_at 新→舊，同時間依 id 遞減
function newestFirst(a: MessageRow, b: MessageRow): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return b.id - a.id
}

export function userTag(db: MockDb, row: UserTagRow): UserTag {
  return { id: row.id, tag: tagRef(db, row.tag_id), kind: row.kind, note: row.note }
}

/** 我自己的資料（spec §7.1 Me）。 */
export function me(db: MockDb, userId: number): Me {
  const u = requireUserRow(db, userId)
  return {
    ...userSummary(db, userId),
    email: u.email,
    bio: u.bio,
    collab_modes: [...u.collab_modes],
    time_slots: [...u.time_slots],
    created_at: u.created_at,
    profile_completed: profileCompleted(db, userId),
    is_admin: isMockAdmin(u),
  }
}

/** 給 F12 `scorePair` 用的媒合輸入：have／want 依類別分桶，值為 tag_id → 名稱。 */
export function matchProfile(db: MockDb, userId: number): MatchProfile {
  const u = requireUserRow(db, userId)
  const have: MatchProfile['have'] = {}
  const want: MatchProfile['want'] = {}
  for (const r of userTagRowsOf(db, userId)) {
    const side = r.kind === 'have' ? have : want
    const category = tagCategory(db, r.tag_id)
    const bucket = side[category] ?? {}
    bucket[r.tag_id] = tagRef(db, r.tag_id).name
    side[category] = bucket
  }
  return { user_id: userId, have, want, modes: [...u.collab_modes], slots: [...u.time_slots] }
}

/**
 * 人物卡片（spec §7.0.4 user_card）。
 * `match` 由呼叫端決定（推薦、搜尋傳入；Profile 傳 null）。傳入的 match 會被複製，
 * 回傳值可以安全地被呼叫端修改而不影響 db 或其他回應。
 */
export function userCard(db: MockDb, meId: number, userId: number, match: MatchInfo | null): UserCard {
  const u = requireUserRow(db, userId)
  const rows = userTagRowsOf(db, userId)
  return {
    ...userSummary(db, userId),
    have_tags: tagRefsWhere(db, rows, (k, c) => k === 'have' && c !== 'trait'),
    want_tags: tagRefsWhere(db, rows, (k, c) => k === 'want' && c !== 'need'),
    trait_tags: tagRefsWhere(db, rows, (_k, c) => c === 'trait'),
    need_tags: tagRefsWhere(db, rows, (_k, c) => c === 'need'),
    collab_modes: [...u.collab_modes],
    time_slots: [...u.time_slots],
    match: match ? copyMatch(match) : null,
    is_saved: db.saved_users.some((s) => s.user_id === meId && s.target_id === userId),
    connection_status: connectionStatus(db, meId, userId),
  }
}

function findConnection(db: MockDb, a: number, b: number): ConnectionRow | undefined {
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  return db.connections.find((c) => c.user_a_id === lo && c.user_b_id === hi)
}

/** 他人 Profile（spec §7.3）。match 固定為 null；互看封鎖的 404 由 handler 處理。 */
export function profile(db: MockDb, meId: number, userId: number): Profile {
  const u = requireUserRow(db, userId)
  const card = userCard(db, meId, userId, null)

  const tags = userTagRowsOf(db, userId)
    .slice()
    .sort((a, b) => {
      const ca = TAG_SORT_ORDER.indexOf(tagCategory(db, a.tag_id))
      const cb = TAG_SORT_ORDER.indexOf(tagCategory(db, b.tag_id))
      if (ca !== cb) return ca - cb
      if (a.kind !== b.kind) return a.kind === 'have' ? -1 : 1
      return a.id - b.id
    })
    .map((r) => userTag(db, r))

  const badges: BadgeSummary[] = []
  for (const badgeType of Object.keys(BADGE_META) as BadgeType[]) {
    const count = db.badges.filter(
      (b) => b.receiver_id === userId && b.badge_type === badgeType && !b.hidden,
    ).length
    if (count === 0) continue
    badges.push({
      badge_type: badgeType,
      label: BADGE_META[badgeType].label,
      count,
      given_by_me: db.badges.some(
        (b) => b.receiver_id === userId && b.giver_id === meId && b.badge_type === badgeType,
      ),
    })
  }

  const pending = pendingInvitationBetween(db, meId, userId)
  const link = findConnection(db, meId, userId)

  return {
    ...card,
    bio: u.bio,
    tags,
    badges,
    stats: {
      connection_count: db.connections.filter((c) => c.user_a_id === userId || c.user_b_id === userId).length,
      exchange_count: db.exchange_records.filter((e) => e.user_id === userId || e.partner_id === userId).length,
      badge_count: db.badges.filter((b) => b.receiver_id === userId && !b.hidden).length,
    },
    connection: {
      status: card.connection_status,
      invitation_id: pending?.id ?? null,
      connection_id: link?.id ?? null,
      purpose: link?.purpose ?? null,
    },
    is_blocked_by_me: db.blocks.some((b) => b.blocker_id === meId && b.blocked_id === userId),
  }
}

/** 收到的 badge（spec §7.4 MyBadge）；giver 為送出者。 */
export function myBadge(db: MockDb, row: BadgeRow): MyBadge {
  return {
    id: row.id,
    badge_type: row.badge_type,
    label: BADGE_META[row.badge_type].label,
    giver: userSummary(db, row.giver_id),
    created_at: row.created_at,
    hidden: row.hidden,
  }
}

export function invitation(db: MockDb, row: InvitationRow): Invitation {
  return {
    id: row.id,
    sender: userSummary(db, row.sender_id),
    receiver: userSummary(db, row.receiver_id),
    purpose: row.purpose,
    message: row.message,
    status: row.status,
    post_id: row.post_id,
    created_at: row.created_at,
    responded_at: row.responded_at,
  }
}

/** 連結（spec §7.6）：user 為 meId 以外的另一方。 */
export function connection(db: MockDb, row: ConnectionRow, meId: number): Connection {
  const otherId = row.user_a_id === meId ? row.user_b_id : row.user_a_id
  return {
    id: row.id,
    user: userSummary(db, otherId),
    purpose: row.purpose,
    created_at: row.created_at,
  }
}

export function message(row: MessageRow): Message {
  return {
    id: row.id,
    sender_id: row.sender_id,
    receiver_id: row.receiver_id,
    body: row.body,
    created_at: row.created_at,
    read_at: row.read_at,
  }
}

/**
 * 我的對話列表（spec §7.7）：每位有往來的對象一筆，依最後一則訊息新→舊。
 * unread_count＝對方傳給我且 read_at 為 null；can_send＝已連結且未互相封鎖。
 */
export function conversations(db: MockDb, meId: number): Conversation[] {
  const peerIds = new Set<number>()
  for (const m of db.messages) {
    if (m.sender_id === meId && m.receiver_id !== meId) peerIds.add(m.receiver_id)
    else if (m.receiver_id === meId && m.sender_id !== meId) peerIds.add(m.sender_id)
  }

  const items = [...peerIds].map((peerId) => {
    const thread = db.messages
      .filter(
        (m) =>
          (m.sender_id === meId && m.receiver_id === peerId) ||
          (m.sender_id === peerId && m.receiver_id === meId),
      )
      .sort(newestFirst)
    const last = thread[0]
    return {
      lastAt: last.created_at,
      lastId: last.id,
      conversation: {
        peer: userSummary(db, peerId),
        last_message: message(last),
        unread_count: thread.filter(
          (m) => m.sender_id === peerId && m.receiver_id === meId && m.read_at === null,
        ).length,
        can_send: isConnected(db, meId, peerId) && !isBlockedEitherWay(db, meId, peerId),
      } satisfies Conversation,
    }
  })

  items.sort((a, b) => {
    if (a.lastAt !== b.lastAt) return a.lastAt < b.lastAt ? 1 : -1
    return b.lastId - a.lastId
  })
  return items.map((x) => x.conversation)
}

/** 我未讀的私訊總數（同 conversations 各列的 unread_count 加總）。 */
export function unreadTotal(db: MockDb, meId: number): number {
  return db.messages.filter((m) => m.receiver_id === meId && m.read_at === null).length
}
