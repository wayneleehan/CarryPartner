// Mock 認證 handler（spec §6.1、§7.1）。回傳值與錯誤 status／code／detail 同 §7.1。
import type { AuthApi } from '@/api/contracts'
import type { Me, TokenOut } from '@/api/types'
import { nowStr } from '../clock'
import { mockToken, requireMe } from '../context'
import { getDb, nextId } from '../db'
import { fail, read, write } from '../respond'
import { me } from '../serializers/people'
import type { MockDb, UserRow } from '../schema'

const USERNAME_RE = /^[A-Za-z0-9_]{3,30}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NICKNAME_MAX = 30
const PASSWORD_MSG = '密碼需 8–72 字元，且包含英文字母與數字'

/** §6.1：長度 8–72（bcrypt 上限 72 bytes），至少含一個英文字母與一個數字。 */
function passwordOk(pw: string): boolean {
  const bytes = new TextEncoder().encode(pw).length
  return pw.length >= 8 && bytes <= 72 && /[A-Za-z]/.test(pw) && /\d/.test(pw)
}

function tokenOut(db: MockDb, userId: number): TokenOut {
  const user: Me = me(db, userId)
  return { access_token: mockToken(userId), token_type: 'bearer', user }
}

export const authMock: AuthApi = {
  register: (b) =>
    write<TokenOut>(() => {
      if (!USERNAME_RE.test(b.username)) {
        fail(422, 'invalid_username', '使用者名稱需為 3–30 字元，只能包含英文字母、數字與底線')
      }
      if (!passwordOk(b.password)) fail(422, 'weak_password', PASSWORD_MSG)
      const nickname = b.nickname.trim()
      const email = b.email.trim().toLowerCase()
      if (nickname.length < 1 || nickname.length > NICKNAME_MAX || !EMAIL_RE.test(email)) {
        fail(422, 'validation_error', '輸入資料格式錯誤')
      }
      const db = getDb()
      const username = b.username.toLowerCase()
      if (db.users.some((u) => u.username === username)) {
        fail(409, 'username_taken', '此使用者名稱已被使用')
      }
      if (db.users.some((u) => u.email === email)) fail(409, 'email_taken', '此 Email 已被註冊')

      const ts = nowStr()
      const row: UserRow = {
        id: nextId('users', db),
        username,
        email,
        password: b.password,
        nickname,
        avatar_url: null,
        school: '',
        department: '',
        grade: '',
        bio: '',
        collab_modes: [],
        time_slots: [],
        is_active: true,
        created_at: ts,
        updated_at: ts,
      }
      db.users.push(row)
      return tokenOut(db, row.id)
    }),

  login: (b) =>
    read<TokenOut>(() => {
      const db = getDb()
      const key = b.login.trim().toLowerCase()
      const user = db.users.find(
        (u) => u.is_active && (u.username === key || u.email === key) && u.password === b.password,
      )
      if (!user) fail(401, 'invalid_credentials', '帳號或密碼錯誤')
      return tokenOut(db, user.id)
    }),

  // 登出只由前端刪除 token（spec §6.2），mock 無伺服器狀態需要清除。
  logout: () => read(() => undefined),

  fetchMe: () => read<Me>(() => me(getDb(), requireMe().id)),

  changePassword: (b) =>
    write<void>(() => {
      const user = requireMe()
      if (!passwordOk(b.new_password)) fail(422, 'weak_password', PASSWORD_MSG)
      if (user.password !== b.current_password) fail(400, 'wrong_password', '目前密碼錯誤')
      user.password = b.new_password
      user.updated_at = nowStr()
    }),
}
