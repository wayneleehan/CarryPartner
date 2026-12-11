// 測試用：重設 demo 資料並以指定使用者登入（spec §12.9.3 之後的 handler 測試共用）。
import { setToken } from '@/api/token'
import { mockToken } from './context'
import { resetMockDb } from './db'
import { DEMO_USER_ID } from './ids'

export function useMockSession(userId: number = DEMO_USER_ID): void {
  resetMockDb()
  setToken(mockToken(userId))
}
