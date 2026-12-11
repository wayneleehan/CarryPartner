import type { CommunityContentApi } from '../contracts'
import { api } from '@/api/http'
import type {
  Announcement,
  CommunityMessage,
  CursorPage,
  Goal,
} from '../types'

export const communityContentHttp: CommunityContentApi = {
  listAnnouncements: (cid) => api<Announcement[]>(`/api/communities/${cid}/announcements`),
  createAnnouncement: (cid, b) =>
    api<Announcement>(`/api/communities/${cid}/announcements`, { method: 'POST', body: b }),
  updateAnnouncement: (cid, aid, b) =>
    api<Announcement>(`/api/communities/${cid}/announcements/${aid}`, { method: 'PATCH', body: b }),
  deleteAnnouncement: (cid, aid) =>
    api<void>(`/api/communities/${cid}/announcements/${aid}`, { method: 'DELETE' }),
  listCommunityMessages: (cid, p) =>
    api<CursorPage<CommunityMessage>>(`/api/communities/${cid}/messages`, {
      query: { before_id: p?.before_id, limit: p?.limit },
    }),
  sendCommunityMessage: (cid, b) =>
    api<CommunityMessage>(`/api/communities/${cid}/messages`, { method: 'POST', body: b }),
  listGoals: (cid) => api<Goal[]>(`/api/communities/${cid}/goals`),
  createGoal: (cid, b) => api<Goal>(`/api/communities/${cid}/goals`, { method: 'POST', body: b }),
  updateGoal: (cid, gid, b) => api<Goal>(`/api/communities/${cid}/goals/${gid}`, { method: 'PATCH', body: b }),
  deleteGoal: (cid, gid) => api<void>(`/api/communities/${cid}/goals/${gid}`, { method: 'DELETE' }),
  addGoalItem: (cid, gid, b) =>
    api<Goal>(`/api/communities/${cid}/goals/${gid}/items`, { method: 'POST', body: b }),
  deleteGoalItem: (cid, itemId) =>
    api<Goal>(`/api/communities/${cid}/goal-items/${itemId}`, { method: 'DELETE' }),
  completeGoalItem: (cid, itemId) =>
    api<Goal>(`/api/communities/${cid}/goal-items/${itemId}/complete`, { method: 'PUT' }),
  uncompleteGoalItem: (cid, itemId) =>
    api<Goal>(`/api/communities/${cid}/goal-items/${itemId}/complete`, { method: 'DELETE' }),
}
