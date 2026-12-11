// Request helper（spec §12.9.4）：模擬延遲、回傳複本、錯誤一律拋 ApiError。
import { ApiError } from '@/api/errors'
import { notifyUnauthorized } from '@/api/token'
import type { CursorPage, Page } from '@/api/types'
import { persist } from './db'

function delay(): Promise<void> {
  // test 模式不等待，讓單元測試快速且確定
  if (import.meta.env.MODE === 'test') return Promise.resolve()
  const ms = 150 + Math.random() * 250
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/** 讀取：等待模擬延遲後執行 fn，回傳複本（頁面改物件不會改到 db）。 */
export async function read<T>(fn: () => T): Promise<T> {
  await delay()
  return structuredClone(fn())
}

/** 寫入：執行 fn，成功後 persist()，回傳複本。fn 內拋出的 ApiError 直接成為 rejection。 */
export async function write<T>(fn: () => T): Promise<T> {
  await delay()
  const result = fn()
  persist()
  return structuredClone(result)
}

/** 拋出與 §7 相同 status／code／detail 的錯誤；401 會先通知 auth store 清除登入。 */
export function fail(status: number, code: string, detail: string): never {
  if (status === 401) notifyUnauthorized()
  throw new ApiError(status, code, detail)
}

/** 一般分頁（spec §3.3）：page 從 1 開始；page_size 夾在 1–50。 */
export function paginate<T>(items: T[], page = 1, page_size = 20): Page<T> {
  const size = clamp(Number.isFinite(page_size) ? Math.floor(page_size) : 20, 1, 50)
  const p = Math.max(1, Number.isFinite(page) ? Math.floor(page) : 1)
  return {
    items: items.slice((p - 1) * size, p * size),
    total: items.length,
    page: p,
    page_size: size,
  }
}

/**
 * 游標分頁（spec §3.3）：取 id < before_id 中最新的 limit 筆，依 id 遞增排列。
 * limit 夾在 1–100，預設 30。
 */
export function cursorPage<T extends { id: number }>(
  items: T[],
  before_id?: number | null,
  limit = 30,
): CursorPage<T> {
  const n = clamp(Math.floor(limit), 1, 100)
  const eligible = items
    .filter((i) => before_id == null || i.id < before_id)
    .sort((a, b) => a.id - b.id)
  const start = Math.max(0, eligible.length - n)
  return { items: eligible.slice(start), has_more: start > 0 }
}
