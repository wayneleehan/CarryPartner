// 他人 Profile、收藏、封鎖、檢舉、Badge（backend plan T4）：每個方法一支 RPC，DTO 由 SQL 直接組好。
import type { UsersApi } from '../contracts'
import type { BadgeSummary, IdOut, MyBadge, Profile, UserCard, UserSummary } from '../types'
import { callRpc } from './rpc'

export const usersSupabase: UsersApi = {
  getProfile: (id) => callRpc<Profile>('api_get_profile', { p_id: id }),
  async saveUser(id) {
    await callRpc<void>('api_save_user', { p_id: id })
  },
  async unsaveUser(id) {
    await callRpc<void>('api_unsave_user', { p_id: id })
  },
  listSavedUsers: () => callRpc<UserCard[]>('api_list_saved_users'),
  async blockUser(id) {
    await callRpc<void>('api_block_user', { p_id: id })
  },
  async unblockUser(id) {
    await callRpc<void>('api_unblock_user', { p_id: id })
  },
  listBlocks: () => callRpc<UserSummary[]>('api_list_blocks'),
  reportUser: (b) => callRpc<IdOut>('api_report_user', { p_body: b }),
  giveBadge: (userId, b) => callRpc<BadgeSummary[]>('api_give_badge', { p_user_id: userId, p_body: b }),
  async withdrawBadge(userId, t) {
    await callRpc<void>('api_withdraw_badge', { p_user_id: userId, p_badge_type: t })
  },
  listMyBadges: () => callRpc<MyBadge[]>('api_list_my_badges'),
  async hideMyBadge(id) {
    await callRpc<void>('api_hide_my_badge', { p_id: id })
  },
  async restoreMyBadge(id) {
    await callRpc<void>('api_restore_my_badge', { p_id: id })
  },
}
