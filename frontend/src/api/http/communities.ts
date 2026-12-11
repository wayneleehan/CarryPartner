import type { CommunitiesApi } from '../contracts'
import { api } from '@/api/http'
import type {
  CommunityDetail,
  CommunitySummary,
  InviteCodeOut,
  JoinOut,
  JoinRequest,
  Member,
  Page,
} from '../types'

export const communitiesHttp: CommunitiesApi = {
  listCommunities: (q) => api<Page<CommunitySummary>>('/api/communities', { query: { ...q } }),
  getRecommendedCommunities: (limit) =>
    api<CommunitySummary[]>('/api/communities/recommended', { query: { limit } }),
  createCommunity: (b) => api<CommunityDetail>('/api/communities', { method: 'POST', body: b }),
  getCommunity: (id) => api<CommunityDetail>(`/api/communities/${id}`),
  updateCommunity: (id, b) => api<CommunityDetail>(`/api/communities/${id}`, { method: 'PATCH', body: b }),
  deleteCommunity: (id) => api<void>(`/api/communities/${id}`, { method: 'DELETE' }),
  joinCommunity: (id, b) => api<JoinOut>(`/api/communities/${id}/join`, { method: 'POST', body: b }),
  leaveCommunity: (id) => api<void>(`/api/communities/${id}/leave`, { method: 'POST' }),
  listMembers: (id) => api<Member[]>(`/api/communities/${id}/members`),
  updateMemberRole: (id, userId, b) =>
    api<Member>(`/api/communities/${id}/members/${userId}`, { method: 'PATCH', body: b }),
  removeMember: (id, userId) => api<void>(`/api/communities/${id}/members/${userId}`, { method: 'DELETE' }),
  listJoinRequests: (id) => api<JoinRequest[]>(`/api/communities/${id}/requests`),
  approveJoinRequest: (id, requestId) =>
    api<JoinRequest>(`/api/communities/${id}/requests/${requestId}/approve`, { method: 'POST' }),
  rejectJoinRequest: (id, requestId) =>
    api<JoinRequest>(`/api/communities/${id}/requests/${requestId}/reject`, { method: 'POST' }),
  inviteMember: (id, b) => api<JoinRequest>(`/api/communities/${id}/invites`, { method: 'POST', body: b }),
  regenerateInviteCode: (id) =>
    api<InviteCodeOut>(`/api/communities/${id}/invite-code/regenerate`, { method: 'POST' }),
  listMyCommunityInvites: () => api<JoinRequest[]>('/api/me/community-invites'),
  acceptCommunityInvite: (requestId) =>
    api<JoinRequest>(`/api/community-invites/${requestId}/accept`, { method: 'POST' }),
  declineCommunityInvite: (requestId) =>
    api<JoinRequest>(`/api/community-invites/${requestId}/decline`, { method: 'POST' }),
}
