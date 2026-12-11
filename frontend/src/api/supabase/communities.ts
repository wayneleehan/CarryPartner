// 社群核心：每個契約方法對應一支 api_* RPC，SQL 已回傳最終 DTO（backend plan T7）。
import type { CommunitiesApi } from '../contracts'
import type {
  CommunityDetail,
  CommunitySummary,
  InviteCodeOut,
  JoinOut,
  JoinRequest,
  Member,
  Page,
} from '../types'
import { callRpc } from './rpc'

export const communitiesSupabase: CommunitiesApi = {
  listCommunities: (q) => callRpc<Page<CommunitySummary>>('api_list_communities', { p_query: q }),
  // mock 對 limit 取 floor；SQL 參數是 int，小數會變成 22P02
  getRecommendedCommunities: (limit = 6) =>
    callRpc<CommunitySummary[]>('api_get_recommended_communities', { p_limit: Math.floor(limit) }),
  createCommunity: (b) => callRpc<CommunityDetail>('api_create_community', { p_body: b }),
  getCommunity: (id) => callRpc<CommunityDetail>('api_get_community', { p_id: id }),
  updateCommunity: (id, b) => callRpc<CommunityDetail>('api_update_community', { p_id: id, p_body: b }),
  async deleteCommunity(id) {
    await callRpc<void>('api_delete_community', { p_id: id })
  },
  joinCommunity: (id, b) => callRpc<JoinOut>('api_join_community', { p_id: id, p_body: b }),
  async leaveCommunity(id) {
    await callRpc<void>('api_leave_community', { p_id: id })
  },
  listMembers: (id) => callRpc<Member[]>('api_list_members', { p_id: id }),
  updateMemberRole: (id, userId, b) =>
    callRpc<Member>('api_update_member_role', { p_id: id, p_user_id: userId, p_body: b }),
  async removeMember(id, userId) {
    await callRpc<void>('api_remove_member', { p_id: id, p_user_id: userId })
  },
  listJoinRequests: (id) => callRpc<JoinRequest[]>('api_list_join_requests', { p_id: id }),
  approveJoinRequest: (id, requestId) =>
    callRpc<JoinRequest>('api_approve_join_request', { p_id: id, p_request_id: requestId }),
  rejectJoinRequest: (id, requestId) =>
    callRpc<JoinRequest>('api_reject_join_request', { p_id: id, p_request_id: requestId }),
  inviteMember: (id, b) => callRpc<JoinRequest>('api_invite_member', { p_id: id, p_body: b }),
  regenerateInviteCode: (id) => callRpc<InviteCodeOut>('api_regenerate_invite_code', { p_id: id }),
  listMyCommunityInvites: () => callRpc<JoinRequest[]>('api_list_my_community_invites'),
  acceptCommunityInvite: (requestId) =>
    callRpc<JoinRequest>('api_accept_community_invite', { p_request_id: requestId }),
  declineCommunityInvite: (requestId) =>
    callRpc<JoinRequest>('api_decline_community_invite', { p_request_id: requestId }),
}
