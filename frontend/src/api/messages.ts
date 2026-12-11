import type { MessagesApi } from './contracts'
import { pickImpl } from './mode'
import { messagesHttp } from './http/messages'
import { messagesMock } from './mock/handlers/messages'
import { messagesSupabase } from './supabase/messages'

const impl: MessagesApi = pickImpl({ mock: messagesMock, http: messagesHttp, supabase: messagesSupabase })
export const {
  listConversations,
  listMessages,
  sendMessage,
  markRead,
  getUnreadCount,
} = impl
