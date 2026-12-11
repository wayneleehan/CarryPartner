// 私訊（backend plan T5）。推播由 SQL 內的 realtime.send 負責，這裡不需要處理 mock 的 dmScript。
import type { MessagesApi } from '../contracts'
import type { Conversation, CursorPage, Message, UnreadOut } from '../types'
import { callRpc } from './rpc'

export const messagesSupabase: MessagesApi = {
  listConversations: () => callRpc<Conversation[]>('api_list_conversations'),
  listMessages: (peerId, p) =>
    callRpc<CursorPage<Message>>('api_list_messages', { p_peer_id: peerId, p_query: p ?? {} }),
  sendMessage: (peerId, b) => callRpc<Message>('api_send_message', { p_peer_id: peerId, p_body: b }),
  markRead: (peerId) => callRpc<UnreadOut>('api_mark_read', { p_peer_id: peerId }),
  getUnreadCount: () => callRpc<UnreadOut>('api_get_unread_count'),
}
