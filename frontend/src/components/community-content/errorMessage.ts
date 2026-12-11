// 把 API 錯誤轉成可顯示的文字（spec §12.7：toast 顯示 ApiError.detail）。
import { ApiError } from '@/api/errors'

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.detail
  if (err instanceof Error && err.message) return err.message
  return '發生錯誤，請稍後再試'
}
