import type { MessagesApi } from '../contracts'
import { api } from '@/api/http'
import type { Conversation, CursorPage, Message, MessageCreateIn, UnreadOut } from '../types'

export const messagesHttp: MessagesApi = {
  listConversations: () => api<Conversation[]>('/api/conversations'),
  listMessages: (peerId, p) =>
    api<CursorPage<Message>>(`/api/conversations/${peerId}/messages`, {
      query: { before_id: p?.before_id, limit: p?.limit },
    }),
  sendMessage: (peerId, b: MessageCreateIn) =>
    api<Message>(`/api/conversations/${peerId}/messages`, { method: 'POST', body: b }),
  markRead: (peerId) => api<UnreadOut>(`/api/conversations/${peerId}/read`, { method: 'POST' }),
  getUnreadCount: () => api<UnreadOut>('/api/messages/unread-count'),
}
