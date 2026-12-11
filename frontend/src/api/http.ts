// 真實 REST 的唯一出口（spec §12.7）。
import { ApiError } from './errors'
import { getToken, notifyUnauthorized } from './token'
import type { ApiErrorBody } from './types'

export { ApiError } from './errors'
export { getToken, setToken, setUnauthorizedHandler } from './token'

export interface ApiOptions {
  method?: string
  body?: unknown
  query?: Record<string, unknown>
  form?: FormData
}

const NETWORK_DETAIL = '連線發生問題，請稍後再試'

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || v === ''
}

function buildQuery(query?: Record<string, unknown>): string {
  if (!query) return ''
  const sp = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      const joined = value.filter((v) => !isBlank(v)).join(',')
      if (joined !== '') sp.append(key, joined)
    } else if (!isBlank(value)) {
      sp.append(key, String(value))
    }
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

async function toApiError(res: Response): Promise<ApiError> {
  let parsed: Partial<ApiErrorBody> | null
  try {
    parsed = (await res.json()) as Partial<ApiErrorBody>
  } catch {
    return new ApiError(res.status, 'network_error', NETWORK_DETAIL)
  }
  const detail = typeof parsed?.detail === 'string' ? parsed.detail : '發生錯誤，請稍後再試'
  const code = typeof parsed?.code === 'string' ? parsed.code : 'error'
  return new ApiError(res.status, code, detail, parsed?.errors)
}

export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let body: BodyInit | undefined
  if (opts.form) {
    body = opts.form // multipart：不設 Content-Type，交給瀏覽器加 boundary
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }

  const url = (import.meta.env.VITE_API_BASE_URL ?? '') + path + buildQuery(opts.query)

  let res: Response
  try {
    res = await fetch(url, { method: opts.method ?? 'GET', headers, body })
  } catch {
    throw new ApiError(0, 'network_error', NETWORK_DETAIL)
  }

  if (res.status === 401) notifyUnauthorized()
  if (!res.ok) throw await toApiError(res)
  if (res.status === 204) return undefined as T

  const text = await res.text()
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    // 2xx 但不是 JSON（例如 SPA fallback 回 HTML）：統一成 network_error，避免裸 SyntaxError
    throw new ApiError(res.status, 'network_error', NETWORK_DETAIL)
  }
}
