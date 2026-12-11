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

/** 對應 api_delete_account 的轉移規則：有其他啟用中成員的社群轉給最早的 admin（否則最早成員）；他人社群內我主辦的活動、建立的目標轉給該社群擁有者。 */
function purgeUser(db: MockDb, uid: number): void {
  for (const c of db.communities.filter((x) => x.creator_id === uid)) {
    const others = db.community_members
      .filter((m) => m.community_id === c.id && m.user_id !== uid && db.users.find((u) => u.id === m.user_id)?.is_active)
      .sort((a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.joined_at.localeCompare(b.joined_at) || a.id - b.id)
    const next = others[0]
    if (!next) continue
    db.community_members = db.community_members.filter((m) => !(m.community_id === c.id && m.user_id === uid))
    next.role = 'owner'
    c.creator_id = next.user_id
  }
  const ownerOf = (cid: number | null) => db.communities.find((c) => c.id === cid && c.creator_id !== uid)?.creator_id
  for (const e of db.events) if (e.host_id === uid) e.host_id = ownerOf(e.community_id) ?? e.host_id
  for (const g of db.community_goals) if (g.created_by === uid) g.created_by = ownerOf(g.community_id) ?? g.created_by
  const gone = (id: number) => id === uid
  // 沒有接手者的社群（含其活動、目標）與個人主辦的活動一併刪除
  const deadComm = new Set(db.communities.filter((c) => gone(c.creator_id)).map((c) => c.id))
  const deadEvents = new Set(db.events.filter((e) => gone(e.host_id) || (e.community_id !== null && deadComm.has(e.community_id))).map((e) => e.id))
  const deadGoals = new Set(db.community_goals.filter((g) => gone(g.created_by) || deadComm.has(g.community_id)).map((g) => g.id))
  const deadPosts = new Set(db.posts.filter((p) => gone(p.author_id)).map((p) => p.id))
  db.communities = db.communities.filter((c) => !deadComm.has(c.id))
  db.community_tags = db.community_tags.filter((r) => !deadComm.has(r.community_id))
  db.community_members = db.community_members.filter((r) => !deadComm.has(r.community_id) && !gone(r.user_id))
  db.community_join_requests = db.community_join_requests.filter((r) => !deadComm.has(r.community_id) && !gone(r.user_id))
  db.community_announcements = db.community_announcements.filter((r) => !deadComm.has(r.community_id) && !gone(r.author_id))
  db.community_messages = db.community_messages.filter((r) => !deadComm.has(r.community_id) && !gone(r.sender_id))
  db.community_goals = db.community_goals.filter((g) => !deadGoals.has(g.id))
  const liveItems = new Set(db.goal_items.filter((i) => !deadGoals.has(i.goal_id)).map((i) => i.id))
  db.goal_items = db.goal_items.filter((i) => liveItems.has(i.id))
  db.goal_item_completions = db.goal_item_completions.filter((r) => liveItems.has(r.item_id) && !gone(r.user_id))
  db.events = db.events.filter((e) => !deadEvents.has(e.id))
  db.event_tags = db.event_tags.filter((r) => !deadEvents.has(r.event_id))
  db.event_rsvps = db.event_rsvps.filter((r) => !deadEvents.has(r.event_id) && !gone(r.user_id))
  db.posts = db.posts.filter((p) => !deadPosts.has(p.id))
  db.post_tags = db.post_tags.filter((r) => !deadPosts.has(r.post_id))
  db.post_likes = db.post_likes.filter((r) => !deadPosts.has(r.post_id) && !gone(r.user_id))
  db.post_comments = db.post_comments.filter((r) => !deadPosts.has(r.post_id) && !gone(r.author_id))
  db.saved_posts = db.saved_posts.filter((r) => !deadPosts.has(r.post_id) && !gone(r.user_id))
  db.user_tags = db.user_tags.filter((r) => !gone(r.user_id))
  db.invitations = db.invitations.filter((r) => !gone(r.sender_id) && !gone(r.receiver_id))
  db.connections = db.connections.filter((r) => !gone(r.user_a_id) && !gone(r.user_b_id))
  db.messages = db.messages.filter((r) => !gone(r.sender_id) && !gone(r.receiver_id))
  db.blocks = db.blocks.filter((r) => !gone(r.blocker_id) && !gone(r.blocked_id))
  db.reports = db.reports.filter((r) => !gone(r.reporter_id) && !gone(r.target_user_id))
  db.saved_users = db.saved_users.filter((r) => !gone(r.user_id) && !gone(r.target_id))
  db.badges = db.badges.filter((r) => !gone(r.receiver_id) && !gone(r.giver_id))
  db.calendar_entries = db.calendar_entries.filter((r) => !gone(r.user_id))
  db.exchange_records = db.exchange_records.filter((r) => !gone(r.user_id))
  db.users = db.users.filter((u) => u.id !== uid)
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
  deleteAccount: (confirm) =>
    write<void>(() => {
      const user = requireMe()
      if (confirm !== user.username) fail(422, 'confirm_mismatch', '請輸入你的使用者名稱以確認刪除')
      purgeUser(getDb(), user.id)
    }),
}
