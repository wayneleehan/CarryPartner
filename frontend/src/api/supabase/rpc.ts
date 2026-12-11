// 所有契約方法共用的 RPC 呼叫與錯誤對照（backend plan §1.3）。
import { ApiError } from '../errors'
import { notifyUnauthorized } from '../token'
import { getSupabase } from './client'

const NETWORK = () => new ApiError(0, 'network_error', '連線發生問題，請稍後再試')
const VALIDATION_CODES = new Set(['22P02', '22003', '23514', '22001', '23502'])
const JWT_CODES = new Set(['PGRST301', 'PGRST302'])

interface PgError {
  code?: string
  message?: string
  details?: string
  hint?: string
}

function unauthorized(): ApiError {
  notifyUnauthorized()
  return new ApiError(401, 'unauthorized', '請先登入')
}

function toApiError(error: PgError, httpStatus: number): ApiError {
  const code = error.code ?? ''
  if (code === 'P0001' && /^\d{3}$/.test(error.hint ?? '')) {
    const status = Number(error.hint)
    if (status === 401) notifyUnauthorized()
    return new ApiError(status, error.message ?? 'error', error.details ?? '')
  }
  if (httpStatus === 0) return NETWORK()
  if (JWT_CODES.has(code) || httpStatus === 401) return unauthorized()
  if (VALIDATION_CODES.has(code)) return new ApiError(422, 'validation_error', '輸入資料格式錯誤')
  console.debug('[supabase rpc]', code, error.message, error.details)
  return new ApiError(500, 'error', '發生錯誤，請稍後再試')
}

export async function callRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const supabase = getSupabase()
  let res
  try {
    res = await supabase.rpc(fn, args)
  } catch {
    throw NETWORK()
  }
  if (res.error) throw toApiError(res.error, res.status)
  return res.data as T
}
