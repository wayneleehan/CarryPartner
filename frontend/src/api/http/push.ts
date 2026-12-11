import { ApiError } from '../errors'
import type { PushApi } from '../contracts'

// 舊的 FastAPI 後端沒有推播；只有 supabase 與 mock 模式支援。
const unsupported = (): Promise<never> => Promise.reject(new ApiError(501, 'not_supported', '此模式不支援推播通知'))

export const pushHttp: PushApi = {
  savePushSubscription: unsupported,
  deletePushSubscription: unsupported,
  getPushStatus: unsupported,
}
