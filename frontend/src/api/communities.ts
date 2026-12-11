import type { CommunitiesApi } from './contracts'
import { pickImpl } from './mode'
import { communitiesHttp } from './http/communities'
import { communitiesMock } from './mock/handlers/communities'
import { communitiesSupabase } from './supabase/communities'

const impl: CommunitiesApi = pickImpl({ mock: communitiesMock, http: communitiesHttp, supabase: communitiesSupabase })
export const {
  listCommunities,
  getRecommendedCommunities,
  createCommunity,
  getCommunity,
  updateCommunity,
  deleteCommunity,
  joinCommunity,
  leaveCommunity,
  listMembers,
  updateMemberRole,
  removeMember,
  listJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  inviteMember,
  regenerateInviteCode,
  listMyCommunityInvites,
  acceptCommunityInvite,
  declineCommunityInvite,
} = impl
