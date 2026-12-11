// 契約對等（backend plan T12 Step 2）：同一位 seed 使用者（demo，id 1）分別以 mock（mock:1）與 supabase（signInSeedUser）
// 呼叫同一個方法、同樣的參數，結果必須一致。需要本機 Supabase 且已 `supabase db reset`（讀取測試不改資料；
// 寫入情境會自己清理，可重複執行）。執行：cd frontend && npm run test:supabase
//
// 比對方式：
//  - 讀取：兩邊都回傳「成功值」或「錯誤（status＋code）」，排除清單內的 key 移除後做完整 deep equal
//    （key 結構、id 清單與順序、total、各種 count、connection_status、my_role、rsvp_open、match.score 全部包含在內）。
//  - 寫入情境：新建資料的 id／時間兩邊不同，所以每一步比對「結構（遞迴 key＋型別）」與明確指定的語意欄位，錯誤碼必須相同。
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ApiError } from '../errors'
import { setToken } from '../token'
import { getDb } from '../mock/db'
import { mockToken } from '../mock/context'
import { useMockSession } from '../mock/testing'
import { adminMock } from '../mock/handlers/admin'
import { authMock } from '../mock/handlers/auth'
import { calendarMock } from '../mock/handlers/calendar'
import { communitiesMock } from '../mock/handlers/communities'
import { communityContentMock } from '../mock/handlers/communityContent'
import { discoverMock } from '../mock/handlers/discover'
import { eventsMock } from '../mock/handlers/events'
import { invitationsMock } from '../mock/handlers/invitations'
import { messagesMock } from '../mock/handlers/messages'
import { postsMock } from '../mock/handlers/posts'
import { profileMock } from '../mock/handlers/profile'
import { usersMock } from '../mock/handlers/users'
import { at, todayTaipei } from '../mock/clock'
import { adminSupabase } from './admin'
import { pushMock, resetMockPush } from '../mock/handlers/push'
import { pushSupabase } from './push'
import { authSupabase } from './auth'
import { calendarSupabase } from './calendar'
import { getSupabase } from './client'
import { communitiesSupabase } from './communities'
import { communityContentSupabase } from './communityContent'
import { discoverSupabase } from './discover'
import { eventsSupabase } from './events'
import { invitationsSupabase } from './invitations'
import { messagesSupabase } from './messages'
import { postsSupabase } from './posts'
import { profileSupabase } from './profile'
import { signInSeedUser } from './testing'
import { usersSupabase } from './users'

interface Api {
  auth: typeof authMock
  profile: typeof profileMock
  users: typeof usersMock
  discover: typeof discoverMock
  invitations: typeof invitationsMock
  messages: typeof messagesMock
  posts: typeof postsMock
  communities: typeof communitiesMock
  content: typeof communityContentMock
  events: typeof eventsMock
  calendar: typeof calendarMock
  admin: typeof adminMock
  push: typeof pushMock
}

const mock: Api = {
  auth: authMock, profile: profileMock, users: usersMock, discover: discoverMock, invitations: invitationsMock,
  messages: messagesMock, posts: postsMock, communities: communitiesMock, content: communityContentMock,
  events: eventsMock, calendar: calendarMock, admin: adminMock, push: pushMock,
}
const sb: Api = {
  auth: authSupabase, profile: profileSupabase, users: usersSupabase, discover: discoverSupabase,
  invitations: invitationsSupabase, messages: messagesSupabase, posts: postsSupabase,
  communities: communitiesSupabase, content: communityContentSupabase, events: eventsSupabase,
  calendar: calendarSupabase, admin: adminSupabase, push: pushSupabase,
}

// ===== 排除清單（≤ 10 項；每一項都要寫理由）=====
/** 讀取比對時整個 key 從兩邊移除。 */
const EXCLUDED_KEYS: readonly { key: string; why: string }[] = [
  { key: 'invite_code', why: '社群邀請碼是隨機產生的（mock 與 DB 各自產生）；「有沒有這個 key」仍由 key 結構檢查負責' },
  { key: 'email', why: 'seed 登入信箱不同：mock 是 demo@demo.curry.tw，本機 auth 是 <username>@example.test（plan §1.1 seed 規則）' },
]
/** 讀取比對時另外做的正規化（不算 key 排除，但同樣要寫理由）。 */
const NORMALIZATIONS: readonly string[] = [
  'tags 陣列：supabase 依 tag id 遞增（app.tag_refs 的約定），mock 依寫入順序 → 兩邊都依 id 排序後再比對（內容、id 仍完全比對）',
  'created_at：seed 中「N 分鐘前」的貼文／留言時間，mock 以載入當下為基準、seed.sql 以產生當下為基準 → created_at 容許 12 小時內的差；其他 *_at（start_at、end_at、joined_at…）嚴格相等',
]
/** 寫入情境中，新建資料天生不同的 key：只比對型別，不比對值。 */
const VOLATILE_KEYS: readonly { key: string; why: string }[] = [
  { key: 'id', why: '新建資料的 id 來自各自的 sequence' },
  { key: 'created_at', why: '時間戳來自各自的時鐘，會差數秒' },
  { key: 'updated_at', why: '同上' },
  { key: 'responded_at', why: '同上' },
  { key: 'joined_at', why: '同上' },
  { key: 'read_at', why: '同上' },
  { key: 'resolved_at', why: '同上（檢舉處理時間）' },
  { key: 'invite_code', why: '隨機產生' },
  { key: 'url', why: '上傳 URL 含各自的 host 與隨機檔名（本檔不測上傳；上傳在 realtime／storage e2e 與 uploads.spec 驗證）' },
]

type Outcome = { ok: true; value: unknown } | { ok: false; status: number; code: string }

async function run(fn: () => Promise<unknown>): Promise<Outcome> {
  try {
    return { ok: true, value: (await fn()) ?? null }
  } catch (e) {
    if (e instanceof ApiError) return { ok: false, status: e.status, code: e.code }
    throw e
  }
}

function strip(v: unknown, keys: ReadonlySet<string>): unknown {
  if (Array.isArray(v)) return v.map((x) => strip(x, keys))
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .filter(([k]) => !keys.has(k))
        .map(([k, x]) => [k, strip(k === 'tags' && Array.isArray(x) ? sortTags(x as { id: number }[]) : x, keys)]),
    )
  }
  return v
}
function sortTags(a: { id: number }[]): unknown[] {
  return [...a].sort((x, y) => (x.id ?? 0) - (y.id ?? 0))
}
const CREATED_TOLERANCE_MS = 12 * 3600 * 1000
function sameCreatedAt(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ta = Date.parse(a), tb = Date.parse(b)
  return Number.isFinite(ta) && Number.isFinite(tb) && Math.abs(ta - tb) <= CREATED_TOLERANCE_MS
}

/** 遞迴 key 結構＋型別；陣列取第一個元素的結構與長度。 */
function shape(v: unknown): unknown {
  if (v === null) return 'null'
  if (Array.isArray(v)) return { array: v.length, item: v.length ? shape(v[0]) : null }
  if (typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, x]) => [k, shape(x)]),
    )
  }
  return typeof v
}

/** 兩個值的差異路徑清單（最多 12 筆；測試失敗訊息可讀）。 */
function diffs(a: unknown, b: unknown, path = '$', out: string[] = []): string[] {
  if (out.length >= 12) return out
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path}.length: supabase=${a.length} mock=${b.length}`)
    for (let i = 0; i < Math.min(a.length, b.length); i++) diffs(a[i], b[i], `${path}[${i}]`, out)
  } else if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a as object), kb = Object.keys(b as object)
    for (const k of new Set([...ka, ...kb])) {
      if (!(k in (a as object))) out.push(`${path}.${k}: supabase 缺少（mock=${JSON.stringify((b as Record<string, unknown>)[k]).slice(0, 60)}）`)
      else if (!(k in (b as object))) out.push(`${path}.${k}: mock 缺少（supabase=${JSON.stringify((a as Record<string, unknown>)[k]).slice(0, 60)}）`)
      else if (k === 'created_at' && sameCreatedAt((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) continue
      else diffs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`, out)
    }
  } else if (JSON.stringify(a) !== JSON.stringify(b)) {
    out.push(`${path}: supabase=${JSON.stringify(a)?.slice(0, 80)} mock=${JSON.stringify(b)?.slice(0, 80)}`)
  }
  return out
}

const exclude = new Set(EXCLUDED_KEYS.map((e) => e.key))
const volatile = new Set(VOLATILE_KEYS.map((e) => e.key))

function loginMock(username: string): void {
  const u = getDb().users.find((x) => x.username === username)
  if (!u) throw new Error(`mock 沒有使用者 ${username}`)
  setToken(mockToken(u.id))
}
async function loginSb(username: string): Promise<void> {
  await getSupabase().auth.signOut({ scope: 'local' })
  await signInSeedUser(username)
}
async function loginBoth(username: string): Promise<void> {
  loginMock(username)
  await loginSb(username)
}

const today = todayTaipei()
const addDays = (d: string, n: number): string => {
  const t = new Date(`${d}T00:00:00Z`)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}

beforeAll(async () => {
  useMockSession(1)
  await signInSeedUser('demo')
})
afterAll(async () => {
  await getSupabase().auth.signOut({ scope: 'local' })
})

// ============================================================
// 讀取：同樣參數，完整比對
// ============================================================
type Call = [string, (a: Api) => Promise<unknown>]
const READS: Call[] = [
  ['auth.fetchMe', (a) => a.auth.fetchMe()],
  ['profile.listMyTags', (a) => a.profile.listMyTags()],
  ['profile.searchTags 全部', (a) => a.profile.searchTags({})],
  ['profile.searchTags category＋q', (a) => a.profile.searchTags({ category: 'skill', q: 'py', limit: 5 })],
  ['users.getProfile(2) 已連結', (a) => a.users.getProfile(2)],
  ['users.getProfile(3) 推薦對象', (a) => a.users.getProfile(3)],
  ['users.getProfile(9) 對方已邀請我', (a) => a.users.getProfile(9)],
  ['users.getProfile(11) 我已邀請', (a) => a.users.getProfile(11)],
  ['users.getProfile(25) 我封鎖的', (a) => a.users.getProfile(25)],
  ['users.getProfile(999999) 不存在', (a) => a.users.getProfile(999999)],
  ['users.listSavedUsers', (a) => a.users.listSavedUsers()],
  ['users.listBlocks', (a) => a.users.listBlocks()],
  ['users.listMyBadges', (a) => a.users.listMyBadges()],
  ['discover.getRecommendations 預設', (a) => a.discover.getRecommendations()],
  ['discover.getRecommendations(3)', (a) => a.discover.getRecommendations(3)],
  ['discover.getRecommendations(30)', (a) => a.discover.getRecommendations(30)],
  ['discover.searchPeople 預設', (a) => a.discover.searchPeople({})],
  ['discover.searchPeople q', (a) => a.discover.searchPeople({ q: '日' })],
  ['discover.searchPeople skill＋slot', (a) => a.discover.searchPeople({ skill: 'Python', slot: 'weekday_night' })],
  ['discover.searchPeople school／grade', (a) => a.discover.searchPeople({ school: '國立政治大學', grade: '大三' })],
  ['discover.searchPeople newest 分頁', (a) => a.discover.searchPeople({ sort: 'newest', page: 2, page_size: 5 })],
  ['discover.searchPeople topic', (a) => a.discover.searchPeople({ topic: 'skill' })],
  ['discover.searchAll python', (a) => a.discover.searchAll({ q: 'python' })],
  ['discover.searchAll type=posts', (a) => a.discover.searchAll({ q: '日文', type: 'posts', limit: 3 })],
  ['discover.searchAll type=communities', (a) => a.discover.searchAll({ q: '羽球', type: 'communities' })],
  ['discover.getTopicStats', (a) => a.discover.getTopicStats()],
  ['discover.getPublicPeers', (a) => a.discover.getPublicPeers()],
  ['invitations.listInvitations 預設', (a) => a.invitations.listInvitations()],
  ['invitations.listInvitations sent／all', (a) => a.invitations.listInvitations({ box: 'sent', status: 'all' })],
  ['invitations.listInvitations received／all', (a) => a.invitations.listInvitations({ box: 'received', status: 'all' })],
  ['invitations.listConnections', (a) => a.invitations.listConnections()],
  ['invitations.listConnections q', (a) => a.invitations.listConnections('y')],
  ['messages.listConversations', (a) => a.messages.listConversations()],
  ['messages.listMessages(2)', (a) => a.messages.listMessages(2)],
  ['messages.listMessages(2) limit', (a) => a.messages.listMessages(2, { limit: 2 })],
  ['messages.listMessages(6)', (a) => a.messages.listMessages(6)],
  ['messages.getUnreadCount', (a) => a.messages.getUnreadCount()],
  ['posts.listPosts 預設', (a) => a.posts.listPosts({})],
  ['posts.listPosts popular', (a) => a.posts.listPosts({ sort: 'popular', page_size: 5 })],
  ['posts.listPosts category＋分頁', (a) => a.posts.listPosts({ category: 'course', page: 2, page_size: 3 })],
  ['posts.listPosts q', (a) => a.posts.listPosts({ q: 'Python' })],
  ['posts.listPosts recruit_status＋mode', (a) => a.posts.listPosts({ recruit_status: 'open', mode: 'online' })],
  ['posts.listPosts author', (a) => a.posts.listPosts({ author_id: 2 })],
  ['posts.listPosts tag', (a) => a.posts.listPosts({ tag: 'Python' })],
  ['posts.getPost(1)', (a) => a.posts.getPost(1)],
  ['posts.getPost(2)', (a) => a.posts.getPost(2)],
  ['posts.getPost(5)', (a) => a.posts.getPost(5)],
  ['posts.getPost(999999)', (a) => a.posts.getPost(999999)],
  ['posts.listComments(1)', (a) => a.posts.listComments(1)],
  ['posts.listComments(2)', (a) => a.posts.listComments(2)],
  ['posts.listSavedPosts', (a) => a.posts.listSavedPosts()],
  ['communities.listCommunities 預設', (a) => a.communities.listCommunities({})],
  ['communities.listCommunities mine', (a) => a.communities.listCommunities({ mine: true })],
  ['communities.listCommunities category＋newest', (a) => a.communities.listCommunities({ category: 'skill', sort: 'newest' })],
  ['communities.listCommunities q', (a) => a.communities.listCommunities({ q: '攝影' })],
  ['communities.getRecommendedCommunities', (a) => a.communities.getRecommendedCommunities()],
  ['communities.getRecommendedCommunities(2)', (a) => a.communities.getRecommendedCommunities(2)],
  ...[1, 2, 3, 4, 5, 6].map((id): Call => [`communities.getCommunity(${id})`, (a) => a.communities.getCommunity(id)]),
  ...[1, 2, 6].map((id): Call => [`communities.listMembers(${id})`, (a) => a.communities.listMembers(id)]),
  ['communities.listJoinRequests(1)', (a) => a.communities.listJoinRequests(1)],
  ['communities.listMyCommunityInvites', (a) => a.communities.listMyCommunityInvites()],
  ...[1, 2, 6].map((id): Call => [`content.listAnnouncements(${id})`, (a) => a.content.listAnnouncements(id)]),
  ...[1, 2, 6].map((id): Call => [`content.listCommunityMessages(${id})`, (a) => a.content.listCommunityMessages(id)]),
  ['content.listCommunityMessages(1) limit', (a) => a.content.listCommunityMessages(1, { limit: 3 })],
  ...[1, 2, 6].map((id): Call => [`content.listGoals(${id})`, (a) => a.content.listGoals(id)]),
  ['events.listEvents 預設', (a) => a.events.listEvents({})],
  ['events.listEvents all', (a) => a.events.listEvents({ scope: 'all', include_cancelled: true })],
  ['events.listEvents past', (a) => a.events.listEvents({ scope: 'past' })],
  ['events.listEvents attending', (a) => a.events.listEvents({ mine: 'attending', scope: 'all' })],
  ['events.listEvents hosting', (a) => a.events.listEvents({ mine: 'hosting', scope: 'all' })],
  ['events.listEvents community', (a) => a.events.listEvents({ community_id: 1, scope: 'all' })],
  ['events.listEvents event_type＋q', (a) => a.events.listEvents({ event_type: 'study', q: 'Python', scope: 'all' })],
  ...Array.from({ length: 10 }, (_, i): Call => [`events.getEvent(${i + 1})`, (a) => a.events.getEvent(i + 1)]),
  [
    'calendar.getCalendar 本月前後各兩週',
    (a) => a.calendar.getCalendar({ start: addDays(today, -14), end: addDays(today, 28) }),
  ],
  ['calendar.checkConflicts', (a) => a.calendar.checkConflicts({ start_at: at(2, '00:00'), end_at: at(2, '23:59') })],
  ['calendar.listExchanges', (a) => a.calendar.listExchanges()],
  ['calendar.getCounters', (a) => a.calendar.getCounters()],
  ['admin.listReports 待處理', (a) => a.admin.listReports()],
  ['admin.listReports 第 2 頁（page_size=2）', (a) => a.admin.listReports({ status: 'open', page: 2, page_size: 2 })],
  ['admin.listReports 非法 status → 錯誤', (a) => a.admin.listReports({ status: 'bogus' as never })],
]

describe('讀取對等：demo 以相同參數呼叫 mock 與 supabase', () => {
  for (const [name, call] of READS) {
    it(name, async () => {
      const m = await run(() => call(mock))
      const s = await run(() => call(sb))
      expect(diffs(shape(strip(s, exclude)), shape(strip(m, exclude))), 'key 結構').toEqual([])
      expect(diffs(strip(s, exclude), strip(m, exclude)), '值').toEqual([]) // 值（含 id 清單與順序、total、count、connection_status、my_role、rsvp_open、match.score）
    })
  }

  it('排除清單 ≤ 10 項，且每項都有理由', () => {
    const all = [...EXCLUDED_KEYS, ...VOLATILE_KEYS]
    expect(EXCLUDED_KEYS.length + NORMALIZATIONS.length).toBeLessThanOrEqual(10) // 讀取比對的排除＋正規化
    expect(new Set(all.map((e) => e.key)).size).toBeLessThanOrEqual(10)
    for (const e of all) expect(e.why.length).toBeGreaterThan(1)
  })
})

// ============================================================
// 寫入情境：兩種模式依同樣步驟執行，逐步比對結果（結構＋錯誤碼＋語意欄位）
// ============================================================
interface Step {
  name: string
  /** 回傳該步驟要比對的值；會在 mock 與 supabase 各執行一次。 */
  call: (a: Api, ctx: Record<string, unknown>) => Promise<unknown>
  /** 登入身分（username）；省略則沿用前一步。 */
  as?: string
  /** 額外檢查語意欄位（兩邊都會呼叫）。 */
  check?: (o: Outcome) => void
}

async function runScenario(steps: Step[], cleanup: Step[]): Promise<void> {
  const ctxs: Record<string, unknown>[] = [{}, {}]
  const execute = async (list: Step[], record: boolean): Promise<void> => {
    for (const st of list) {
      if (st.as) await loginBoth(st.as)
      const m = await run(() => st.call(mock, ctxs[0]!))
      const s = await run(() => st.call(sb, ctxs[1]!))
      if (!record) continue
      if (process.env.PARITY_DEBUG) console.log(st.name, JSON.stringify({ m, s }).slice(0, 600))
      expect(diffs(shape(strip(s, volatile)), shape(strip(m, volatile))), `${st.name}：結構`).toEqual([])
      if (!m.ok || !s.ok) {
        expect(s, `${st.name}：錯誤碼`).toEqual(m)
      } else {
        expect(diffs(strip(s.value, volatile), strip(m.value, volatile)), `${st.name}：值`).toEqual([])
      }
      st.check?.(m)
      st.check?.(s)
    }
  }
  try {
    await execute(steps, true)
  } finally {
    await execute(cleanup, false) // best-effort；讓測試可重複執行
    await loginBoth('demo')
  }
}

const idOf = (o: Outcome): number => (o.ok ? (o.value as { id: number }).id : -1)
const okOf = (o: Outcome): unknown => (o.ok ? o.value : null)

describe('寫入情境對等', () => {
  it('1. 邀請 → 接受 → 私訊', async () => {
    // 找一位和 demo 完全沒有往來（邀請、連結、封鎖）的 seed 使用者
    const db = getDb()
    const related = new Set<number>([1])
    for (const i of db.invitations) { if (i.status !== 'pending') continue; if (i.sender_id === 1) related.add(i.receiver_id); if (i.receiver_id === 1) related.add(i.sender_id) }
    for (const c of db.connections) { if (c.user_a_id === 1) related.add(c.user_b_id); if (c.user_b_id === 1) related.add(c.user_a_id) }
    for (const b of db.blocks) { if (b.blocker_id === 1) related.add(b.blocked_id); if (b.blocked_id === 1) related.add(b.blocker_id) }
    const peer = db.users.find((u) => u.is_active && !related.has(u.id))
    if (!peer) throw new Error('mock seed 找不到和 demo 沒有往來的使用者')
    const P = peer.id
    await runScenario(
      [
        {
          name: `demo 邀請 ${peer.username}`, as: 'demo',
          call: async (a, c) => { const r = await a.invitations.sendInvitation({ receiver_id: P, purpose: 'course', message: '一起複習吧' }); c.inv = r.id; return r },
          check: (o) => expect(okOf(o)).toMatchObject({ status: 'pending' }),
        },
        { name: '重複邀請 → 錯誤', call: (a) => a.invitations.sendInvitation({ receiver_id: P, purpose: 'course', message: 'again' }) },
        { name: 'demo 未連結不能私訊', call: (a) => a.messages.sendMessage(P, { body: 'hi' }) },
        { name: '對方收件匣', as: peer.username, call: (a) => a.invitations.listInvitations({ box: 'received' }) },
        {
          name: '對方接受',
          call: async (a, c) => a.invitations.acceptInvitation(c.inv as number),
          check: (o) => expect((okOf(o) as { invitation: { status: string } }).invitation.status).toBe('accepted'),
        },
        { name: '對方傳私訊', call: (a) => a.messages.sendMessage(1, { body: '好啊！' }) },
        { name: 'demo 看到未讀', as: 'demo', call: (a) => a.messages.getUnreadCount() },
        { name: 'demo 看對話', call: (a) => a.messages.listMessages(P) },
        { name: 'demo 標記已讀', call: (a) => a.messages.markRead(P) },
        { name: 'demo 的對話列表', call: (a) => a.messages.listConversations() },
        { name: '已連結 → connection_status', call: (a) => a.users.getProfile(P), check: (o) => expect((okOf(o) as { connection_status: string }).connection_status).toBe('connected') },
      ],
      [{ name: '清理', as: 'demo', call: (a) => a.invitations.removeConnection(P) }],
    )
  })

  it('2. 加入私密社群（invite_code）', async () => {
    // 自己建一個私密社群（不動 seed 資料）：yuki 建立 → demo 用錯誤碼／正確碼加入 → 清理
    await runScenario(
      [
        {
          name: 'yuki 建立私密社群', as: 'yuki',
          call: async (a, c) => {
            const d = await a.communities.createCommunity({ name: '對等測試私密社群', category: 'skill', tags: [{ name: 'Python', category: 'skill' }], description: '測試用', max_members: 5, visibility: 'private' })
            c.cid = d.id
            c.code = d.invite_code
            return d
          },
        },
        { name: 'demo 看私密社群（非成員）', as: 'demo', call: (a, c) => a.communities.getCommunity(c.cid as number) },
        { name: 'demo 非成員不能看成員', call: (a, c) => a.communities.listMembers(c.cid as number) },
        { name: 'demo 非成員不能看聊天', call: (a, c) => a.content.listCommunityMessages(c.cid as number) },
        { name: 'demo 錯誤邀請碼 → 視為一般申請（pending）', call: (a, c) => a.communities.joinCommunity(c.cid as number, { invite_code: 'WRONG-CODE' }), check: (o) => expect(okOf(o)).toMatchObject({ status: 'pending' }) },
        { name: 'demo 再申請 → 錯誤（已有 pending 申請）', call: (a, c) => a.communities.joinCommunity(c.cid as number, { message: '想加入' }) },
        { name: 'demo 以邀請碼加入', call: (a, c) => a.communities.joinCommunity(c.cid as number, { invite_code: c.code as string }), check: (o) => expect(okOf(o)).toMatchObject({ status: 'joined' }) },
        { name: '加入後 my_role／member_count', call: async (a, c) => { const d = await a.communities.getCommunity(c.cid as number); return { my_role: d.my_role, member_count: d.member_count, my_request_status: d.my_request_status } } },
        { name: '加入後可看成員', call: async (a, c) => (await a.communities.listMembers(c.cid as number)).length },
        { name: '加入後可聊天', call: (a, c) => a.content.sendCommunityMessage(c.cid as number, { body: '大家好' }) },
        { name: '重複加入 → 錯誤', call: (a, c) => a.communities.joinCommunity(c.cid as number, { invite_code: c.code as string }) },
        { name: '離開', call: (a, c) => a.communities.leaveCommunity(c.cid as number) },
        { name: '離開後不能看聊天', call: (a, c) => a.content.listCommunityMessages(c.cid as number) },
      ],
      [{ name: '清理', as: 'yuki', call: async (a, c) => { if (c.cid) await a.communities.deleteCommunity(c.cid as number).catch(() => undefined) } }],
    )
  })

  it('3. RSVP 額滿', async () => {
    const db = getDb()
    const full = db.events.find((e) => {
      if (e.capacity === null || e.status !== 'active') return false
      const going = db.event_rsvps.filter((r) => r.event_id === e.id && r.status === 'going').length
      return going >= e.capacity && e.start_at > `${today}T00:00:00`
    })
    const open = db.events.find((e) => e.id !== full?.id && e.status === 'active' && e.start_at > `${today}T00:00:00` && !db.event_rsvps.some((r) => r.event_id === e.id && r.user_id === 1) && (e.capacity === null || db.event_rsvps.filter((r) => r.event_id === e.id && r.status === 'going').length < e.capacity))
    if (!open) throw new Error('mock seed 找不到可 RSVP 的未來活動')
    const steps: Step[] = [
      { name: 'RSVP 未滿的活動', as: 'demo', call: (a) => a.events.rsvpEvent(open.id, { status: 'going' }) },
      { name: 'RSVP 後 my_rsvp／going_count', call: async (a) => { const e = await a.events.getEvent(open.id); return { my: e.my_rsvp, going: e.going_count } } },
      { name: '改為 maybe', call: (a) => a.events.rsvpEvent(open.id, { status: 'maybe' }) },
      { name: '取消 RSVP', call: (a) => a.events.cancelRsvp(open.id) },
    ]
    if (full) {
      steps.push(
        { name: `RSVP 額滿的活動 ${full.id}`, call: (a) => a.events.rsvpEvent(full.id, { status: 'going' }) },
        { name: '額滿活動 rsvp_open', call: async (a) => { const e = await a.events.getEvent(full.id); return { rsvp_open: e.rsvp_open, going: e.going_count } } },
      )
    }
    await runScenario(steps, [{ name: '清理', as: 'demo', call: async (a) => { await a.events.cancelRsvp(open.id).catch(() => undefined); if (full) await a.events.cancelRsvp(full.id).catch(() => undefined) } }])
    expect(full, 'mock seed 應該有一場額滿的未來活動，才能測到額滿錯誤碼').toBeTruthy()
  })

  it('4. 送 badge', async () => {
    await runScenario(
      [
        { name: '送 badge 給已連結的 yuki(2)', as: 'demo', call: (a) => a.users.giveBadge(2, { badge_type: 'helpful' }) },
        { name: '重複送 → 錯誤', call: (a) => a.users.giveBadge(2, { badge_type: 'helpful' }) },
        { name: '送給自己 → 錯誤', call: (a) => a.users.giveBadge(1, { badge_type: 'helpful' }) },
        { name: '送給未連結 → 錯誤', call: (a) => a.users.giveBadge(10, { badge_type: 'helpful' }) },
        { name: 'yuki 看到 badge', as: 'yuki', call: (a) => a.users.listMyBadges() },
        { name: '收回', as: 'demo', call: (a) => a.users.withdrawBadge(2, 'helpful') },
        { name: '再收回 → 錯誤', call: (a) => a.users.withdrawBadge(2, 'helpful') },
      ],
      [{ name: '清理', as: 'demo', call: (a) => a.users.withdrawBadge(2, 'helpful').catch(() => undefined) }],
    )
  })

  it('5. 封鎖', async () => {
    await runScenario(
      [
        { name: '封鎖 siyu(12)', as: 'demo', call: (a) => a.users.blockUser(12) },
        { name: '封鎖清單', call: (a) => a.users.listBlocks() },
        { name: '看被封鎖者的 profile', call: (a) => a.users.getProfile(12) },
        { name: '邀請被封鎖者 → 錯誤', call: (a) => a.invitations.sendInvitation({ receiver_id: 12, purpose: 'course', message: 'x' }) },
        { name: '被封鎖者看我的 profile', as: 'siyu', call: (a) => a.users.getProfile(1) },
        { name: '被封鎖者邀請我 → 錯誤', call: (a) => a.invitations.sendInvitation({ receiver_id: 1, purpose: 'course', message: 'x' }) },
        { name: '解除封鎖', as: 'demo', call: (a) => a.users.unblockUser(12) },
        { name: '封鎖清單（空）', call: (a) => a.users.listBlocks() },
      ],
      [{ name: '清理', as: 'demo', call: (a) => a.users.unblockUser(12).catch(() => undefined) }],
    )
  })

  it('6. 發文 → 留言 → 刪除', async () => {
    await runScenario(
      [
        {
          name: '發文', as: 'demo',
          call: async (a, c) => {
            const p = await a.posts.createPost({
              category: 'interest', subcategory: '運動交流', title: '對等測試：週末羽球', body: '想找人打球。', tags: [{ name: '羽球', category: 'interest' }],
              mode: 'offline', time_slots: ['weekend_day'], headcount: null,
            })
            c.post = p.id
            return p
          },
        },
        { name: '讀取剛發的文', call: (a, c) => a.posts.getPost(c.post as number) },
        { name: '按讚', call: (a, c) => a.posts.likePost(c.post as number) },
        { name: '收藏', call: (a, c) => a.posts.savePost(c.post as number) },
        {
          name: '留言', as: 'yuki',
          call: async (a, c) => { const r = await a.posts.addComment(c.post as number, { body: '算我一個' }); c.comment = r.id; return r },
        },
        { name: '回覆留言', call: (a, c) => a.posts.addComment(c.post as number, { body: '回覆', parent_id: c.comment as number }) },
        { name: '留言列表', as: 'demo', call: (a, c) => a.posts.listComments(c.post as number) },
        { name: '他人不能刪我的留言 → 錯誤', as: 'boyu', call: (a, c) => a.posts.deleteComment(c.comment as number) },
        { name: '刪留言', as: 'yuki', call: (a, c) => a.posts.deleteComment(c.comment as number) },
        { name: '他人不能刪我的文 → 錯誤', as: 'boyu', call: (a, c) => a.posts.deletePost(c.post as number) },
        { name: '刪文', as: 'demo', call: (a, c) => a.posts.deletePost(c.post as number) },
        { name: '刪後讀取 → 404', call: (a, c) => a.posts.getPost(c.post as number) },
      ],
      [
        {
          name: '清理', as: 'demo',
          call: async (a, c) => { if (c.post) await a.posts.deletePost(c.post as number).catch(() => undefined) },
        },
      ],
    )
    void idOf
  })
  it('7. 刪除帳號：確認字串錯誤 → 422（不實際刪除）', async () => {
    await runScenario(
      [
        { name: '確認字串錯誤 → 錯誤', as: 'demo', call: (a) => a.auth.deleteAccount('not-my-username') },
        { name: '帳號仍在', call: async (a) => (await a.auth.fetchMe()).username },
      ],
      [],
    )
  })

  it('8. 檢舉管理：略過、停用、恢復、權限', async () => {
    // 寫入檢舉受每位檢舉者每日 20 次的限制；這個情境 yuki、boyu 各送 1 筆。
    // 檢舉永遠留在 supabase（API 沒有刪除），所以只比對這兩筆的內容，累計數只比對「≥ 1」。
    const mine = (a: Api, id: number) => a.admin.listReports({ page_size: 50 }).then((p) => p.items.find((r) => r.id === id) ?? null)
    const trimCount = <T extends { target_report_count: number } | null>(r: T) =>
      r && { ...r, target_report_count: r.target_report_count >= 1 }
    await runScenario(
      [
        {
          name: 'yuki 檢舉 yating', as: 'yuki',
          call: async (a, c) => { const r = await a.users.reportUser({ target_user_id: 14, reason: 'spam', detail: '對等測試' }); c.r1 = r.id; return r },
        },
        { name: '非管理員不能列出 → 403', call: (a) => a.admin.listReports() },
        { name: '非管理員不能處理 → 403', call: (a, c) => a.admin.resolveReport(c.r1 as number, { action: 'dismiss' }) },
        { name: 'demo 看到這筆待處理', as: 'demo', call: async (a, c) => trimCount(await mine(a, c.r1 as number)) },
        { name: '略過（備註會 trim）', call: (a, c) => a.admin.resolveReport(c.r1 as number, { action: 'dismiss', note: ' 查無違規 ' }) },
        { name: '已處理再處理 → 409', call: (a, c) => a.admin.resolveReport(c.r1 as number, { action: 'suspend' }) },
        { name: '找不到檢舉 → 404', call: (a) => a.admin.resolveReport(999999, { action: 'dismiss' }) },
        { name: '備註過長 → 422', call: (a) => a.admin.resolveReport(1, { action: 'dismiss', note: 'x'.repeat(501) }) },
        {
          name: 'boyu 檢舉 yating', as: 'boyu',
          call: async (a, c) => { const r = await a.users.reportUser({ target_user_id: 14, reason: 'fake', detail: '對等測試 2' }); c.r2 = r.id; return r },
        },
        { name: '停用被檢舉者', as: 'demo', call: (a, c) => a.admin.resolveReport(c.r2 as number, { action: 'suspend', note: '重複違規' }) },
        { name: '被停用者呼叫 API → 401', as: 'yating', call: (a) => a.auth.fetchMe() },
        { name: '不能停用自己 → 400', as: 'demo', call: (a) => a.admin.setUserActive(1, false) },
        { name: '找不到使用者 → 404', call: (a) => a.admin.setUserActive(999999, true) },
        { name: '恢復', call: (a) => a.admin.setUserActive(14, true) },
        { name: '恢復後可再呼叫 API', as: 'yating', call: async (a) => (await a.auth.fetchMe()).username },
      ],
      [{ name: '清理', as: 'demo', call: (a) => a.admin.setUserActive(14, true).catch(() => undefined) }],
    )
  })

  it('9. 推播訂閱：新增、覆蓋、刪除、非 https、權限', async () => {
    resetMockPush()
    const e = (n: number) => `https://push.parity.test/${n}`
    const sub = (n: number) => ({ endpoint: e(n), p256dh: 'k', auth: 'a' })
    await runScenario(
      [
        { name: '起初 0 筆', as: 'yuki', call: (a) => a.push.getPushStatus() },
        { name: '新增', call: (a) => a.push.savePushSubscription(sub(1)) },
        { name: '同 endpoint 覆蓋', call: (a) => a.push.savePushSubscription(sub(1)) },
        { name: 'http endpoint → 422', call: (a) => a.push.savePushSubscription({ ...sub(2), endpoint: 'http://push.parity.test/2' }) },
        { name: '別人看不到', as: 'boyu', call: (a) => a.push.getPushStatus() },
        { name: '別人刪不掉', call: (a) => a.push.deletePushSubscription(e(1)) },
        { name: '刪除自己的', as: 'yuki', call: (a) => a.push.deletePushSubscription(e(1)) },
        { name: '刪除後 0 筆', call: (a) => a.push.getPushStatus() },
      ],
      [{ name: '清理', as: 'yuki', call: (a) => a.push.deletePushSubscription(e(1)).catch(() => undefined) }],
    )
  })
})
