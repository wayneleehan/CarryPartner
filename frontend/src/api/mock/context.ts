// 登入身分（spec §12.9.4）：token 格式 `mock:<userId>`，不做任何加密。
import { getToken } from '@/api/token'
import { getDb } from './db'
import { fail } from './respond'
import type { UserRow } from './schema'

const TOKEN_RE = /^mock:(\d+)$/

export function mockToken(id: number): string {
  return `mock:${id}`
}

/** 只解析格式，不檢查使用者是否存在。 */
export function parseMockToken(token: string | null): number | null {
  if (!token) return null
  const m = TOKEN_RE.exec(token)
  return m ? Number(m[1]) : null
}

/** 目前 localStorage token 對應的使用者 id；格式錯或沒有 token 回傳 null。 */
export function currentUserId(): number | null {
  return parseMockToken(getToken())
}

/** 取得目前登入的使用者列；無 token、格式錯、不存在或停用 → 401 `unauthorized`。 */
export function requireMe(): UserRow {
  const id = currentUserId()
  const user = id === null ? undefined : getDb().users.find((u) => u.id === id)
  if (!user || !user.is_active) fail(401, 'unauthorized', '請先登入')
  return user
}
