import { ApiError } from '@/api/errors'

// F02 stub 的預設實作；F33–F42 覆寫 handler 後不再使用。
export const notImplemented = (): Promise<never> =>
  Promise.reject(new ApiError(501, 'mock_not_implemented', '[mock] 此功能尚未實作'))
