// 共用的衍生欄位計算（spec §12.9.3）。衍生值一律在這裡即時算，不寫入 db。
import type { ConnectionStatus, TagCategory, TagRef, UserSummary } from '@/api/types'
import type { InvitationRow, MockDb, UserRow } from '../schema'

function requireTag(db: MockDb, tagId: number) {
  const t = db.tags.find((x) => x.id === tagId)
  if (!t) throw new Error(`mock: 找不到標籤 ${tagId}`)
  return t
}

function requireUser(db: MockDb, userId: number): UserRow {
  const u = db.users.find((x) => x.id === userId)
  if (!u) throw new Error(`mock: 找不到使用者 ${userId}`)
  return u
}

export function tagRef(db: MockDb, tagId: number): TagRef {
  const t = requireTag(db, tagId)
  return { id: t.id, name: t.name, category: t.category }
}

export function tagCategory(db: MockDb, tagId: number): TagCategory {
  return requireTag(db, tagId).category
}

export function userSummary(db: MockDb, userId: number): UserSummary {
  const u = requireUser(db, userId)
  return {
    id: u.id,
    username: u.username,
    nickname: u.nickname,
    avatar_url: u.avatar_url,
    school: u.school,
    department: u.department,
    grade: u.grade,
  }
}

/** A 封鎖 B 或 B 封鎖 A。 */
export function isBlockedEitherWay(db: MockDb, a: number, b: number): boolean {
  return db.blocks.some(
    (x) => (x.blocker_id === a && x.blocked_id === b) || (x.blocker_id === b && x.blocked_id === a),
  )
}

/** 我封鎖的 ∪ 封鎖我的（spec §3.4 被封鎖過濾）。 */
export function blockedIdsFor(db: MockDb, me: number): Set<number> {
  const ids = new Set<number>()
  for (const b of db.blocks) {
    if (b.blocker_id === me) ids.add(b.blocked_id)
    if (b.blocked_id === me) ids.add(b.blocker_id)
  }
  return ids
}

/** 兩人是否已連結（connections 以 a<b 儲存）。 */
export function isConnected(db: MockDb, a: number, b: number): boolean {
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  return db.connections.some((c) => c.user_a_id === lo && c.user_b_id === hi)
}

/** 兩人之間任一方向的 pending 邀請。 */
export function pendingInvitationBetween(db: MockDb, a: number, b: number): InvitationRow | undefined {
  return db.invitations.find(
    (i) =>
      i.status === 'pending' &&
      ((i.sender_id === a && i.receiver_id === b) || (i.sender_id === b && i.receiver_id === a)),
  )
}

/** 以 `me` 的角度看 `other` 的連結狀態（spec §7.0.3 connection_status）。 */
export function connectionStatus(db: MockDb, me: number, other: number): ConnectionStatus {
  if (me === other) return 'self'
  if (isConnected(db, me, other)) return 'connected'
  const pending = pendingInvitationBetween(db, me, other)
  if (pending) return pending.sender_id === me ? 'pending_sent' : 'pending_received'
  return 'none'
}

/** §7.1：school、department、grade 皆非空，且至少 1 個非 trait 的 have，以及至少 1 個 want／need。 */
export function profileCompleted(db: MockDb, userId: number): boolean {
  const u = db.users.find((x) => x.id === userId)
  if (!u || !u.school || !u.department || !u.grade) return false
  const rows = db.user_tags.filter((ut) => ut.user_id === userId)
  const hasHave = rows.some((ut) => ut.kind === 'have' && tagCategory(db, ut.tag_id) !== 'trait')
  const hasWant = rows.some((ut) => ut.kind === 'want' || tagCategory(db, ut.tag_id) === 'need')
  return hasHave && hasWant
}

/** 第一個非 trait 的 have 標籤名稱（依 user_tags 的 id 排序），沒有則 null。 */
export function headlineTag(db: MockDb, userId: number): string | null {
  const rows = db.user_tags
    .filter((ut) => ut.user_id === userId && ut.kind === 'have')
    .sort((a, b) => a.id - b.id)
  for (const ut of rows) {
    const t = requireTag(db, ut.tag_id)
    if (t.category !== 'trait') return t.name
  }
  return null
}
