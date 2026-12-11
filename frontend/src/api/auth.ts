import type { AuthApi } from './contracts'
import { pickImpl } from './mode'
import { authHttp } from './http/auth'
import { authMock } from './mock/handlers/auth'
import { authSupabase } from './supabase/auth'

const impl: AuthApi = pickImpl({ mock: authMock, http: authHttp, supabase: authSupabase })
export const {
  register,
  login,
  logout,
  fetchMe,
  changePassword,
  deleteAccount,
} = impl
