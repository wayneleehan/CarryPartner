import type { AuthApi } from '../contracts'
import { ApiError } from '../errors'
import type { Me } from '../types'
import { getSupabase } from './client'
import { callRpc } from './rpc'

const notSupported = (): Promise<never> =>
  Promise.reject(new ApiError(400, 'not_supported', '請使用 Google 帳號登入'))

export const authSupabase: AuthApi = {
  register: notSupported,
  login: notSupported,
  changePassword: notSupported,
  async fetchMe() {
    try {
      return await callRpc<Me>('api_fetch_me')
    } catch (e) {
      // 已通過 Google 驗證但沒有可用的 profile：清掉本機 session，避免重新整理後停在半登入狀態
      if (e instanceof ApiError && e.status === 401) {
        try {
          await getSupabase().auth.signOut({ scope: 'local' })
        } catch {
          // 清理失敗不影響原本的錯誤
        }
      }
      throw e
    }
  },
  async logout() {
    await getSupabase().auth.signOut()
  },
}
