// 私訊 handler（spec §7.7、§8.4、§12.9.5）。
import type { MessagesApi } from '@/api/contracts'
import type { Message, UnreadOut } from '@/api/types'
import { publish } from '../bus'
import { requireMe } from '../context'
import { nowStr } from '../clock'
import { getDb, nextId } from '../db'
import { scheduleReply } from '../realtime/dmScript'
import { isBlockedEitherWay, isConnected } from '../serializers/base'
import { conversations, message, unreadTotal } from '../serializers/people'
import { cursorPage, fail, read, write } from '../respond'
import type { MessageRow, MockDb, UserRow } from '../schema'

const BODY_MAX_CHARS = 2000
const BLOCKED_DETAIL = '目前無法私訊這位使用者'

function requirePeer(db: MockDb, peerId: number): UserRow {
  const peer = db.users.find((u) => u.id === peerId)
  if (!peer || !peer.is_active) fail(404, 'user_not_found', '找不到使用者')
  return peer
}

/** 去除前後空白後須為 1–2000 字（以 code point 計），否則 422。 */
function cleanBody(raw: string): string {
  const body = raw.trim()
  const len = Array.from(body).length
  if (len < 1 || len > BODY_MAX_CHARS) fail(422, 'validation_error', '輸入資料格式錯誤')
  return body
}

function isThreadMessage(m: MessageRow, meId: number, peerId: number): boolean {
  return (
    (m.sender_id === meId && m.receiver_id === peerId) || (m.sender_id === peerId && m.receiver_id === meId)
  )
}

export const messagesMock: MessagesApi = {
  listConversations: async () => read(() => conversations(getDb(), requireMe().id)),

  listMessages: async (peerId, p) =>
    read(() => {
      const meId = requireMe().id
      const db = getDb()
      requirePeer(db, peerId)
      const items: Message[] = db.messages.filter((m) => isThreadMessage(m, meId, peerId)).map(message)
      return cursorPage(items, p?.before_id, p?.limit)
    }),

  sendMessage: async (peerId, b) => {
    const meId = requireMe().id
    const sent = await write<Message>(() => {
      const db = getDb()
      const body = cleanBody(b.body)
      const peer = requirePeer(db, peerId)
      if (isBlockedEitherWay(db, meId, peer.id)) fail(403, 'blocked', BLOCKED_DETAIL)
      if (!isConnected(db, meId, peer.id)) fail(403, 'not_connected', '建立連結後才能私訊')

      const row: MessageRow = {
        id: nextId('messages', db),
        sender_id: meId,
        receiver_id: peer.id,
        body,
        created_at: nowStr(),
        read_at: null,
      }
      db.messages.push(row)
      // 寫入之後才推播（bus.publish 非同步遞送）
      publish([meId, peer.id], { type: 'dm.new', data: { message: message(row) } })
      publish([peer.id], { type: 'unread.update', data: { total: unreadTotal(db, peer.id) } })
      return message(row)
    })
    // 送出成功後，對方可能自動回覆
    scheduleReply(peerId, meId)
    return sent
  },

  markRead: async (peerId) =>
    write<UnreadOut>(() => {
      const meId = requireMe().id
      const db = getDb()
      requirePeer(db, peerId)
      const readAt = nowStr()
      for (const m of db.messages) {
        if (m.sender_id === peerId && m.receiver_id === meId && m.read_at === null) m.read_at = readAt
      }
      const total = unreadTotal(db, meId)
      publish([meId], { type: 'unread.update', data: { total } })
      return { total }
    }),

  getUnreadCount: async () => read<UnreadOut>(() => ({ total: unreadTotal(getDb(), requireMe().id) })),
}
