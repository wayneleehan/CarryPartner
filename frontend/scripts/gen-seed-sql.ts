// 產生 supabase/seed.sql（plan §2.5）：呼叫 mock 的 buildSeed()，把 29 張表轉成 SQL。
// 執行：`npm run gen-seed-sql`（vite-node，沿用 vite 的 '@' alias），輸出到 stdout。
// 本機專用：seed 會寫入 app.dev_flags（開放 seed 帳號的密碼登入），任何雲端流程都不可套用（禁止 `db push --include-seed`）。
import { buildSeed } from '../src/api/mock/seed/index'
import { MOCK_ADMIN_USERNAMES } from '../src/api/mock/admins'
import type { MockDb, TableName } from '../src/api/mock/schema'

type Row = Record<string, unknown>

// 各表要寫入的欄位（與 supabase/migrations/20261211000100_core_schema.sql 同名；users 另外處理）。
// 順序同時是 FK 相依順序：被參照的表在前。
const TABLES: Array<{ table: Exclude<TableName, 'users'>; cols: string[] }> = [
  { table: 'tags', cols: ['id', 'name', 'name_key', 'category', 'is_preset', 'created_by', 'created_at'] },
  { table: 'user_tags', cols: ['id', 'user_id', 'tag_id', 'kind', 'note', 'created_at'] },
  {
    table: 'posts',
    cols: ['id', 'author_id', 'category', 'subcategory', 'title', 'body', 'need_type', 'mode', 'time_slots', 'headcount', 'image_url', 'recruit_status', 'created_at', 'updated_at'],
  },
  { table: 'post_tags', cols: ['post_id', 'tag_id'] },
  { table: 'post_likes', cols: ['post_id', 'user_id', 'created_at'] },
  { table: 'post_comments', cols: ['id', 'post_id', 'author_id', 'parent_id', 'body', 'created_at'] },
  { table: 'saved_posts', cols: ['user_id', 'post_id', 'created_at'] },
  { table: 'invitations', cols: ['id', 'sender_id', 'receiver_id', 'purpose', 'message', 'status', 'post_id', 'created_at', 'responded_at'] },
  { table: 'connections', cols: ['id', 'user_a_id', 'user_b_id', 'purpose', 'invitation_id', 'created_at'] },
  { table: 'messages', cols: ['id', 'sender_id', 'receiver_id', 'body', 'created_at', 'read_at'] },
  { table: 'blocks', cols: ['id', 'blocker_id', 'blocked_id', 'created_at'] },
  { table: 'reports', cols: ['id', 'reporter_id', 'target_user_id', 'reason', 'detail', 'status', 'created_at', 'resolved_at', 'resolved_by', 'resolution_note'] },
  { table: 'saved_users', cols: ['user_id', 'target_id', 'created_at'] },
  { table: 'badges', cols: ['id', 'receiver_id', 'giver_id', 'badge_type', 'hidden', 'created_at'] },
  {
    table: 'communities',
    cols: ['id', 'name', 'avatar_url', 'category', 'description', 'goal_text', 'max_members', 'visibility', 'invite_code', 'creator_id', 'created_at', 'updated_at'],
  },
  { table: 'community_tags', cols: ['community_id', 'tag_id'] },
  { table: 'community_members', cols: ['id', 'community_id', 'user_id', 'role', 'joined_at'] },
  {
    table: 'community_join_requests',
    cols: ['id', 'community_id', 'user_id', 'direction', 'invited_by', 'message', 'status', 'created_at', 'resolved_at', 'resolved_by'],
  },
  { table: 'community_announcements', cols: ['id', 'community_id', 'author_id', 'title', 'body', 'is_pinned', 'created_at', 'updated_at'] },
  { table: 'community_messages', cols: ['id', 'community_id', 'sender_id', 'body', 'created_at'] },
  { table: 'community_goals', cols: ['id', 'community_id', 'title', 'description', 'due_date', 'created_by', 'created_at'] },
  { table: 'goal_items', cols: ['id', 'goal_id', 'title', 'position'] },
  { table: 'goal_item_completions', cols: ['item_id', 'user_id', 'completed_at'] },
  {
    table: 'events',
    cols: ['id', 'community_id', 'host_id', 'title', 'description', 'event_type', 'start_at', 'end_at', 'location', 'online_url', 'cover_url', 'capacity', 'rsvp_deadline', 'status', 'created_at', 'updated_at'],
  },
  { table: 'event_tags', cols: ['event_id', 'tag_id'] },
  { table: 'event_rsvps', cols: ['event_id', 'user_id', 'status', 'updated_at'] },
  { table: 'calendar_entries', cols: ['id', 'user_id', 'title', 'kind', 'start_at', 'end_at', 'location', 'note', 'partner_id', 'created_at'] },
  { table: 'exchange_records', cols: ['id', 'user_id', 'partner_id', 'event_id', 'title', 'happened_at', 'note', 'created_at'] },
]

// profiles 在 auth trigger 建立後才用 update 補欄位（username 已由 raw_app_meta_data.username 指定，這裡再寫一次當作一致性保險）
const PROFILE_COLS = ['username', 'nickname', 'avatar_url', 'school', 'department', 'grade', 'bio', 'collab_modes', 'time_slots', 'is_active', 'created_at', 'updated_at']

const DATETIME_COLS = new Set([
  'created_at', 'updated_at', 'responded_at', 'read_at', 'joined_at', 'resolved_at',
  'completed_at', 'start_at', 'end_at', 'rsvp_deadline', 'happened_at',
])
const DATE_COLS = new Set(['due_date'])

const DAY_MS = 86_400_000
const USERNAME_RE = /^[a-z0-9_]{3,30}$/

function str(s: string): string {
  return `'${s.replace(/'/g, "''")}'`
}

function utcDay(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y!, m! - 1, d!)
}

/** 相對 seeded_on 的天數；`YYYY-MM-DDTHH:MM:SS` → app.now_tpe() 當天 + days + 時間（內嵌；supabase CLI 以 batch 套用 seed，pg_temp 函式在 parse 階段尚不存在）。 */
function dateTimeExpr(value: string, seededOn: string): string {
  const [date, time] = value.split('T')
  if (!date || !time) throw new Error(`不是 datetime：${value}`)
  const days = Math.round((utcDay(date) - utcDay(seededOn)) / DAY_MS)
  return `((app.now_tpe()::date + (${days})) + ${str(time.length === 5 ? `${time}:00` : time)}::time)::timestamp(0)`
}

function dateExpr(value: string, seededOn: string): string {
  const days = Math.round((utcDay(value) - utcDay(seededOn)) / DAY_MS)
  return `(app.now_tpe()::date + (${days}))`
}

function lit(col: string, value: unknown, seededOn: string): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return String(value)
  if (Array.isArray(value)) {
    return value.length === 0 ? "'{}'::text[]" : `array[${value.map((v) => str(String(v))).join(', ')}]::text[]`
  }
  if (typeof value === 'string') {
    if (DATETIME_COLS.has(col)) return dateTimeExpr(value, seededOn)
    if (DATE_COLS.has(col)) return dateExpr(value, seededOn)
    return str(value)
  }
  throw new Error(`無法輸出欄位 ${col} 的值：${String(value)}`)
}

/** 檢查 mock row 的 key 與預期欄位完全一致，避免 mock schema 與 SQL schema 悄悄漂移。 */
function assertShape(table: string, row: Row, cols: string[]): void {
  const keys = Object.keys(row).sort().join(',')
  const want = [...cols].sort().join(',')
  if (keys !== want) throw new Error(`${table} 欄位與 seed 產生器不一致：mock=[${keys}] sql=[${want}]`)
}

function uuidFor(kind: 'user' | 'identity', n: number): string {
  const prefix = kind === 'user' ? '00000000-0000-4000-8000-' : '00000000-0000-4000-9000-'
  return prefix + String(n).padStart(12, '0')
}

/** 把 mock 資料庫轉成 seed.sql 的內容（純函式）。 */
export function buildSeedSql(db: MockDb): string {
  const seededOn = db.seeded_on
  const out: string[] = []
  const emit = (s = ''): void => {
    out.push(s)
  }

  emit('-- 本檔由 frontend/scripts/gen-seed-sql.ts 產生（npm run gen-seed-sql），請勿手改。')
  emit('-- 僅限本機：寫入 app.dev_flags 後，seed 帳號（<username>@example.test／demo1234）才能密碼登入。')
  emit('-- 雲端禁止套用（不得使用 `supabase db push --include-seed`）。')
  emit('-- 所有時間都以 db reset 當天為基準：app.now_tpe()::date + <相對天數> + <台北時間>。')
  emit()
  emit('-- guard：auth.users 已有 Google 帳號代表這是真實專案，直接中止，避免 seed 帳號與密碼登入旗標進到雲端。')
  emit('do $guard$')
  emit('begin')
  emit("  if exists (select 1 from auth.users u where u.raw_app_meta_data ->> 'provider' = 'google')")
  emit("     or exists (select 1 from auth.identities i where i.provider = 'google') then")
  emit("    raise exception 'seed.sql 僅限本機：偵測到 Google 帳號，拒絕執行';")
  emit('  end if;')
  emit('end $guard$;')
  emit()
  emit("insert into app.dev_flags (key, enabled) values ('allow_password_login', true);")
  emit()
  emit()

  // 1. auth.users＋auth.identities（auth trigger 依 seed_profile_id 以固定 id 建立 profiles）
  const users = [...db.users].sort((a, b) => a.id - b.id)
  emit('-- auth.users：trigger 會建立對應的 profiles（固定 id）')
  for (const u of users) {
    if (!USERNAME_RE.test(u.username)) throw new Error(`username 不合 profiles 規則：${u.username}`)
    const email = `${u.username}@example.test`
    const uid = uuidFor('user', u.id)
    const app = JSON.stringify({ provider: 'email', providers: ['email'], seed_profile_id: u.id, username: u.username })
    const meta = JSON.stringify({ full_name: u.nickname })
    emit(
      'insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, ' +
        'raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, ' +
        'email_change_token_new, email_change) values (' +
        `'00000000-0000-0000-0000-000000000000', '${uid}', 'authenticated', 'authenticated', ${str(email)}, ` +
        `extensions.crypt(${str(u.password)}, extensions.gen_salt('bf')), now(), ` +
        `${str(app)}::jsonb, ${str(meta)}::jsonb, now(), now(), '', '', '', '');`,
    )
  }
  emit()
  emit('-- auth.identities（GoTrue 密碼登入需要）')
  for (const u of users) {
    const email = `${u.username}@example.test`
    const uid = uuidFor('user', u.id)
    const identity = JSON.stringify({ sub: uid, email, email_verified: true })
    emit(
      'insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at) values (' +
        `'${uuidFor('identity', u.id)}', '${uid}', ${str(identity)}::jsonb, 'email', '${uid}', now(), now(), now());`,
    )
  }
  emit()

  // 2. profiles 補欄位（先停用 updated_at trigger，才能保留 seed 的 updated_at）
  emit('-- profiles：補上 trigger 沒有填的欄位')
  emit('alter table public.profiles disable trigger profiles_touch_updated_at;')
  for (const u of users) {
    assertShape('users', u as unknown as Row, ['id', 'email', 'password', ...PROFILE_COLS])
    const sets = PROFILE_COLS.map((c) => `${c} = ${lit(c, (u as unknown as Row)[c], seededOn)}`)
    emit(`update public.profiles set ${sets.join(', ')} where id = ${u.id};`)
  }
  emit('alter table public.profiles enable trigger profiles_touch_updated_at;')
  emit()

  // 2b. 管理員：mock 的管理員帳號（demo）也寫進 app.admins，本機才能手動測試檢舉管理（雲端不跑 seed）
  emit('-- app.admins：本機測試用管理員（與 mock 相同）')
  const adminNames = MOCK_ADMIN_USERNAMES.map((n) => str(n)).join(', ')
  emit(
    `insert into app.admins (auth_user_id) select p.auth_user_id from public.profiles p where p.username in (${adminNames});`,
  )
  emit()

  // 3. 其餘 28 張表（明確 id）
  for (const { table, cols } of TABLES) {
    const rows = db[table] as unknown as Row[]
    emit(`-- ${table}`)
    if (rows.length === 0) {
      emit()
      continue
    }
    const sorted = cols.includes('id') ? [...rows].sort((a, b) => (a.id as number) - (b.id as number)) : rows
    const values = sorted.map((row) => {
      assertShape(table, row, cols)
      return `(${cols.map((c) => lit(c, row[c], seededOn)).join(', ')})`
    })
    emit(`insert into public.${table} (${cols.join(', ')}) values`)
    emit(values.join(',\n') + ';')
    emit()
  }

  // 4. identity sequence 對齊
  emit('-- identity sequence 對齊（下一個 id＝max(id)+1）')
  const withId = [{ table: 'profiles', cols: ['id'] }, ...TABLES].filter((t) => t.cols.includes('id'))
  for (const { table } of withId) {
    emit(
      `select setval(pg_get_serial_sequence('public.${table}', 'id'), coalesce((select max(id) from public.${table}), 0) + 1, false);`,
    )
  }
  emit()
  return out.join('\n')
}

// 直接執行（vite-node）時輸出到 stdout；在 vitest 內被 import 時不輸出
if (!process.env.VITEST) {
  process.stdout.write(buildSeedSql(buildSeed()))
}
