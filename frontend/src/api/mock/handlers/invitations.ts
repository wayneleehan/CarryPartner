import type { InvitationsApi } from '@/api/contracts'
import type { AcceptOut, Connection, Invitation, InvitationCreateIn, InvitationPurpose } from '@/api/types'
import { PURPOSE_LABELS } from '@/constants'
import { requireMe } from '../context'
import { nowStr } from '../clock'
import { getDb, nextId } from '../db'
import type { ConnectionRow, InvitationRow } from '../schema'
import {
  isBlockedEitherWay,
  isConnected,
  pendingInvitationBetween,
} from '../serializers/base'
import { connection as connectionOut, invitation as invitationOut } from '../serializers/people'
import { fail, read, write } from '../respond'

const MESSAGE_MAX = 500
const PURPOSES = Object.keys(PURPOSE_LABELS) as InvitationPurpose[]

/** 新→舊（created_at desc，同時間 id desc）。 */
function newestFirst<T extends { id: number; created_at: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
}

function notPendingError(): never {
  return fail(409, 'invitation_not_pending', '這則邀請已經處理過了')
}

export const invitationsMock: InvitationsApi = {
  sendInvitation: (b: InvitationCreateIn) =>
    write((): Invitation => {
      const me = requireMe()
      const db = getDb()
      if (!PURPOSES.includes(b.purpose) || b.message.length > MESSAGE_MAX) {
        fail(422, 'validation_error', '輸入資料格式錯誤')
      }
      if (b.receiver_id === me.id) fail(400, 'cannot_invite_self', '不能邀請自己')
      const receiver = db.users.find((u) => u.id === b.receiver_id)
      if (!receiver || !receiver.is_active) fail(404, 'user_not_found', '找不到使用者')
      if (isBlockedEitherWay(db, me.id, receiver.id)) fail(403, 'blocked', '無法與此使用者互動')
      if (isConnected(db, me.id, receiver.id)) fail(409, 'already_connected', '你們已經是交流連結')
      const pending = pendingInvitationBetween(db, me.id, receiver.id)
      if (pending) {
        if (pending.sender_id === me.id) fail(409, 'invitation_pending', '已送出邀請，等待對方回覆')
        fail(409, 'reverse_invitation_pending', '對方已經邀請你，請直接接受')
      }
      const postId = b.post_id ?? null
      if (postId !== null && !db.posts.some((p) => p.id === postId)) {
        fail(404, 'post_not_found', '找不到貼文')
      }
      const row: InvitationRow = {
        id: nextId('invitations', db),
        sender_id: me.id,
        receiver_id: receiver.id,
        purpose: b.purpose,
        message: b.message,
        status: 'pending',
        post_id: postId,
        created_at: nowStr(),
        responded_at: null,
      }
      db.invitations.push(row)
      return invitationOut(db, row)
    }),

  listInvitations: (p) =>
    read((): Invitation[] => {
      const me = requireMe()
      const db = getDb()
      const box = p?.box ?? 'received'
      const status = p?.status ?? 'pending'
      const rows = db.invitations.filter(
        (i) =>
          (box === 'received' ? i.receiver_id === me.id : i.sender_id === me.id) &&
          (status === 'all' || i.status === 'pending'),
      )
      return newestFirst(rows).map((r) => invitationOut(db, r))
    }),

  acceptInvitation: (id: number) =>
    write((): AcceptOut => {
      const me = requireMe()
      const db = getDb()
      const inv = db.invitations.find((i) => i.id === id && i.receiver_id === me.id)
      if (!inv) fail(404, 'not_found', '找不到邀請')
      if (inv.status !== 'pending') notPendingError()
      if (isBlockedEitherWay(db, me.id, inv.sender_id)) fail(403, 'blocked', '無法與此使用者互動')
      const now = nowStr()
      inv.status = 'accepted'
      inv.responded_at = now
      const row: ConnectionRow = {
        id: nextId('connections', db),
        user_a_id: Math.min(inv.sender_id, inv.receiver_id),
        user_b_id: Math.max(inv.sender_id, inv.receiver_id),
        purpose: inv.purpose,
        invitation_id: inv.id,
        created_at: now,
      }
      db.connections.push(row)
      return { invitation: invitationOut(db, inv), connection: connectionOut(db, row, me.id) }
    }),

  declineInvitation: (id: number) =>
    write((): Invitation => {
      const me = requireMe()
      const db = getDb()
      const inv = db.invitations.find((i) => i.id === id && i.receiver_id === me.id)
      if (!inv) fail(404, 'not_found', '找不到邀請')
      if (inv.status !== 'pending') notPendingError()
      inv.status = 'declined'
      inv.responded_at = nowStr()
      return invitationOut(db, inv)
    }),

  cancelInvitation: (id: number) =>
    write((): Invitation => {
      const me = requireMe()
      const db = getDb()
      const inv = db.invitations.find((i) => i.id === id && i.sender_id === me.id)
      if (!inv) fail(404, 'not_found', '找不到邀請')
      if (inv.status !== 'pending') notPendingError()
      inv.status = 'cancelled'
      inv.responded_at = nowStr()
      return invitationOut(db, inv)
    }),

  listConnections: (q?: string) =>
    read((): Connection[] => {
      const me = requireMe()
      const db = getDb()
      const rows = db.connections.filter((c) => c.user_a_id === me.id || c.user_b_id === me.id)
      const items = newestFirst(rows).map((r) => connectionOut(db, r, me.id))
      const needle = q?.trim().toLowerCase() ?? ''
      if (!needle) return items
      return items.filter(
        (c) =>
          c.user.nickname.toLowerCase().includes(needle) ||
          c.user.username.toLowerCase().includes(needle),
      )
    }),

  removeConnection: (id: number) =>
    write((): void => {
      const me = requireMe()
      const db = getDb()
      const idx = db.connections.findIndex(
        (c) => c.id === id && (c.user_a_id === me.id || c.user_b_id === me.id),
      )
      if (idx < 0) fail(404, 'not_found', '找不到連結')
      db.connections.splice(idx, 1)
    }),
}
