import { ApiError } from '../errors'
import type { AdminApi } from '../contracts'

// 舊的 FastAPI 後端沒有檢舉管理；只有 supabase 與 mock 模式支援。
const unsupported = (): Promise<never> =>
  Promise.reject(new ApiError(501, 'not_supported', '此模式不支援檢舉管理'))

export const adminHttp: AdminApi = {
  listReports: unsupported,
  resolveReport: unsupported,
  setUserActive: unsupported,
}
