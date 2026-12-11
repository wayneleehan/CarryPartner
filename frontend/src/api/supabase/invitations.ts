// 邀請與連結（backend plan T5）。SQL 已回傳最終 DTO，這裡只組 RPC 參數。
import type { InvitationsApi } from '../contracts'
import type { AcceptOut, Connection, Invitation } from '../types'
import { callRpc } from './rpc'

export const invitationsSupabase: InvitationsApi = {
  sendInvitation: (b) => callRpc<Invitation>('api_send_invitation', { p_body: b }),
  listInvitations: (p) => callRpc<Invitation[]>('api_list_invitations', { p_query: p ?? {} }),
  acceptInvitation: (id) => callRpc<AcceptOut>('api_accept_invitation', { p_id: id }),
  declineInvitation: (id) => callRpc<Invitation>('api_decline_invitation', { p_id: id }),
  cancelInvitation: (id) => callRpc<Invitation>('api_cancel_invitation', { p_id: id }),
  listConnections: (q) => callRpc<Connection[]>('api_list_connections', { p_q: q ?? null }),
  removeConnection: async (id) => {
    await callRpc<void>('api_remove_connection', { p_id: id })
  },
}
