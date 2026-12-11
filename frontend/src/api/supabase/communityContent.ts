// 社群內容（公告、聊天、目標）：每個契約方法對應一支 api_* RPC，SQL 已回傳最終 DTO（backend plan T8）。
import type { CommunityContentApi } from '../contracts'
import type { Announcement, CommunityMessage, CursorPage, Goal } from '../types'
import { callRpc } from './rpc'

export const communityContentSupabase: CommunityContentApi = {
  listAnnouncements: (cid) => callRpc<Announcement[]>('api_list_announcements', { p_cid: cid }),
  createAnnouncement: (cid, b) => callRpc<Announcement>('api_create_announcement', { p_cid: cid, p_body: b }),
  updateAnnouncement: (cid, aid, b) =>
    callRpc<Announcement>('api_update_announcement', { p_cid: cid, p_aid: aid, p_body: b }),
  async deleteAnnouncement(cid, aid) {
    await callRpc<void>('api_delete_announcement', { p_cid: cid, p_aid: aid })
  },
  listCommunityMessages: (cid, p) =>
    callRpc<CursorPage<CommunityMessage>>('api_list_community_messages', {
      p_cid: cid,
      p_query: { before_id: p?.before_id, limit: p?.limit },
    }),
  sendCommunityMessage: (cid, b) => callRpc<CommunityMessage>('api_send_community_message', { p_cid: cid, p_body: b }),
  listGoals: (cid) => callRpc<Goal[]>('api_list_goals', { p_cid: cid }),
  createGoal: (cid, b) => callRpc<Goal>('api_create_goal', { p_cid: cid, p_body: b }),
  updateGoal: (cid, gid, b) => callRpc<Goal>('api_update_goal', { p_cid: cid, p_gid: gid, p_body: b }),
  async deleteGoal(cid, gid) {
    await callRpc<void>('api_delete_goal', { p_cid: cid, p_gid: gid })
  },
  addGoalItem: (cid, gid, b) => callRpc<Goal>('api_add_goal_item', { p_cid: cid, p_gid: gid, p_body: b }),
  deleteGoalItem: (cid, itemId) => callRpc<Goal>('api_delete_goal_item', { p_cid: cid, p_item_id: itemId }),
  completeGoalItem: (cid, itemId) => callRpc<Goal>('api_complete_goal_item', { p_cid: cid, p_item_id: itemId }),
  uncompleteGoalItem: (cid, itemId) => callRpc<Goal>('api_uncomplete_goal_item', { p_cid: cid, p_item_id: itemId }),
}
