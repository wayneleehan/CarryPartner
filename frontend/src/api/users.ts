import type { UsersApi } from './contracts'
import { pickImpl } from './mode'
import { usersHttp } from './http/users'
import { usersMock } from './mock/handlers/users'
import { usersSupabase } from './supabase/users'

const impl: UsersApi = pickImpl({ mock: usersMock, http: usersHttp, supabase: usersSupabase })
export const {
  getProfile,
  saveUser,
  unsaveUser,
  listSavedUsers,
  blockUser,
  unblockUser,
  listBlocks,
  reportUser,
  giveBadge,
  withdrawBadge,
  listMyBadges,
  hideMyBadge,
  restoreMyBadge,
} = impl
