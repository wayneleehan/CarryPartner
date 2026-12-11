// Mock 的管理員：demo 帳號（本機 seed.sql 也會把同一批 username 寫進 app.admins，見 scripts/gen-seed-sql.ts）。
import type { UserRow } from './schema'

export const MOCK_ADMIN_USERNAMES: readonly string[] = ['demo']

export function isMockAdmin(u: Pick<UserRow, 'username'>): boolean {
  return MOCK_ADMIN_USERNAMES.includes(u.username)
}
