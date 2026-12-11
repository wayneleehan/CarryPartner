import type { ProfileApi } from './contracts'
import { pickImpl } from './mode'
import { profileHttp } from './http/profile'
import { profileMock } from './mock/handlers/profile'
import { profileSupabase } from './supabase/profile'

const impl: ProfileApi = pickImpl({ mock: profileMock, http: profileHttp, supabase: profileSupabase })
export const {
  updateProfile,
  listMyTags,
  addMyTag,
  updateMyTag,
  deleteMyTag,
  searchTags,
} = impl
