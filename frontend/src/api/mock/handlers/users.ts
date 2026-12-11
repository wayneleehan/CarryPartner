// 他人 Profile、收藏人物、封鎖、檢舉、Badge（spec §7.3、§7.4、§5.6、§5.7）。
import type { UsersApi } from '@/api/contracts'
import { BADGE_META } from '@/constants'
import type { BadgeSummary, BadgeType, IdOut, ReportReason } from '@/api/types'
import { nowStr } from '../clock'
import { getDb, nextId } from '../db'
import { requireMe } from '../context'
import { fail, read, write } from '../respond'
import type { MockDb, UserRow } from '../schema'
import { isBlockedEitherWay, isConnected, userSummary } from '../serializers/base'
import { myBadge, profile, userCard } from '../serializers/people'

const BADGE_TYPES = Object.keys(BADGE_META) as BadgeType[]
const REPORT_REASONS: readonly ReportReason[] = ['spam', 'harassment', 'inappropriate', 'fake', 'other']

/** 存在且啟用的使用者；否則 404 `user_not_found`（spec §2 helpers：get_user_or_404）。 */
function requireUser(db: MockDb, id: number): UserRow {
  const u = db.users.find((x) => x.id === id)
  if (!u || !u.is_active) fail(404, 'user_not_found', '找不到使用者')
  return u
}

/** 收到的 badge 依建立時間新→舊，同時間依 id 遞減。 */
function newestBadgeFirst(a: { created_at: string; id: number }, b: { created_at: string; id: number }): number {
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
  return b.id - a.id
}

function setBadgeHidden(badgeId: number, hidden: boolean): void {
  const db = getDb()
  const meId = requireMe().id
  const row = db.badges.find((x) => x.id === badgeId && x.receiver_id === meId)
  if (!row) fail(404, 'not_found', '找不到這個 badge')
  row.hidden = hidden
}

export const usersMock: UsersApi = {
  getProfile: (id) =>
    read(() => {
      const db = getDb()
      const meId = requireMe().id
      requireUser(db, id)
      // 對方封鎖我 → 404（spec §7.3）；我封鎖對方時仍可看，由 is_blocked_by_me 標示
      if (db.blocks.some((b) => b.blocker_id === id && b.blocked_id === meId)) {
        fail(404, 'user_not_found', '找不到使用者')
      }
      return profile(db, meId, id)
    }),

  saveUser: (id) =>
    write(() => {
      const db = getDb()
      const meId = requireMe().id
      if (id === meId) fail(400, 'cannot_save_self', '不能收藏自己')
      requireUser(db, id)
      if (isBlockedEitherWay(db, meId, id)) fail(404, 'user_not_found', '找不到使用者')
      // 已收藏也回 204（不重複寫入）
      if (!db.saved_users.some((s) => s.user_id === meId && s.target_id === id)) {
        db.saved_users.push({ user_id: meId, target_id: id, created_at: nowStr() })
      }
    }),

  unsaveUser: (id) =>
    write(() => {
      const db = getDb()
      const meId = requireMe().id
      db.saved_users = db.saved_users.filter((s) => !(s.user_id === meId && s.target_id === id))
    }),

  listSavedUsers: () =>
    read(() => {
      const db = getDb()
      const meId = requireMe().id
      return db.saved_users
        .filter((s) => s.user_id === meId)
        .sort((a, b) => {
          if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
          return b.target_id - a.target_id
        })
        .map((s) => userCard(db, meId, s.target_id, null))
    }),

  blockUser: (id) =>
    write(() => {
      const db = getDb()
      const meId = requireMe().id
      if (id === meId) fail(400, 'cannot_block_self', '不能封鎖自己')
      requireUser(db, id)
      const now = nowStr()
      if (!db.blocks.some((b) => b.blocker_id === meId && b.blocked_id === id)) {
        db.blocks.push({ id: nextId('blocks', db), blocker_id: meId, blocked_id: id, created_at: now })
      }
      // 連帶效果（spec §7.3）：刪連結、取消兩人之間的 pending 邀請、移除雙方互相收藏
      const lo = Math.min(meId, id)
      const hi = Math.max(meId, id)
      db.connections = db.connections.filter((c) => !(c.user_a_id === lo && c.user_b_id === hi))
      for (const inv of db.invitations) {
        const between =
          (inv.sender_id === meId && inv.receiver_id === id) || (inv.sender_id === id && inv.receiver_id === meId)
        if (inv.status === 'pending' && between) {
          inv.status = 'cancelled'
          inv.responded_at = now
        }
      }
      db.saved_users = db.saved_users.filter(
        (s) => !((s.user_id === meId && s.target_id === id) || (s.user_id === id && s.target_id === meId)),
      )
    }),

  unblockUser: (id) =>
    write(() => {
      const db = getDb()
      const meId = requireMe().id
      db.blocks = db.blocks.filter((b) => !(b.blocker_id === meId && b.blocked_id === id))
    }),

  listBlocks: () =>
    read(() => {
      const db = getDb()
      const meId = requireMe().id
      return db.blocks
        .filter((b) => b.blocker_id === meId)
        .sort((a, b) => {
          if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
          return b.id - a.id
        })
        .map((b) => userSummary(db, b.blocked_id))
    }),

  // 檢舉只存檔（spec §4.3 reports；v1 沒有後台審核）
  reportUser: (b) =>
    write((): IdOut => {
      const db = getDb()
      const meId = requireMe().id
      if (!REPORT_REASONS.includes(b.reason)) fail(422, 'validation_error', '輸入資料格式錯誤')
      if (b.target_user_id === meId) fail(400, 'cannot_report_self', '不能檢舉自己')
      requireUser(db, b.target_user_id)
      const id = nextId('reports', db)
      db.reports.push({
        id,
        reporter_id: meId,
        target_user_id: b.target_user_id,
        reason: b.reason,
        detail: (b.detail ?? '').trim(),
        status: 'open',
        created_at: nowStr(),
        resolved_at: null,
        resolved_by: null,
        resolution_note: '',
      })
      return { id }
    }),

  giveBadge: (userId, b) =>
    write((): BadgeSummary[] => {
      const db = getDb()
      const meId = requireMe().id
      if (!BADGE_TYPES.includes(b.badge_type)) fail(422, 'validation_error', '輸入資料格式錯誤')
      if (userId === meId) fail(400, 'cannot_badge_self', '不能對自己送 badge')
      requireUser(db, userId)
      if (isBlockedEitherWay(db, meId, userId)) fail(403, 'blocked', '目前無法送 badge')
      if (!isConnected(db, meId, userId)) fail(403, 'not_connected', '建立連結後才能送 badge')
      // 含已隱藏的紀錄：隱藏後送出者不能重送同類型（spec §4.4 UNIQUE）
      const dup = db.badges.some(
        (x) => x.receiver_id === userId && x.giver_id === meId && x.badge_type === b.badge_type,
      )
      if (dup) fail(409, 'badge_already_given', '已經送過這個 badge')
      db.badges.push({
        id: nextId('badges', db),
        receiver_id: userId,
        giver_id: meId,
        badge_type: b.badge_type,
        hidden: false,
        created_at: nowStr(),
      })
      return profile(db, meId, userId).badges
    }),

  withdrawBadge: (userId, t) =>
    write(() => {
      const db = getDb()
      const meId = requireMe().id
      const idx = db.badges.findIndex(
        (x) => x.receiver_id === userId && x.giver_id === meId && x.badge_type === t,
      )
      if (idx < 0) fail(404, 'not_found', '找不到這個 badge')
      db.badges.splice(idx, 1)
    }),

  listMyBadges: () =>
    read(() => {
      const db = getDb()
      const meId = requireMe().id
      return db.badges
        .filter((x) => x.receiver_id === meId)
        .sort(newestBadgeFirst)
        .map((x) => myBadge(db, x))
    }),

  hideMyBadge: (id) => write(() => setBadgeHidden(id, true)),

  restoreMyBadge: (id) => write(() => setBadgeHidden(id, false)),
}
