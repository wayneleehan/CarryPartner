import type { CommunityContentApi } from './contracts'
import { pickImpl } from './mode'
import { communityContentHttp } from './http/communityContent'
import { communityContentMock } from './mock/handlers/communityContent'
import { communityContentSupabase } from './supabase/communityContent'

const impl: CommunityContentApi = pickImpl({ mock: communityContentMock, http: communityContentHttp, supabase: communityContentSupabase })
export const {
  listAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  listCommunityMessages,
  sendCommunityMessage,
  listGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  addGoalItem,
  deleteGoalItem,
  completeGoalItem,
  uncompleteGoalItem,
} = impl
