// Mock 資料庫的持久化與初始化（spec §12.9.3）。
// 模組載入時零副作用：不讀寫 localStorage、不建資料、不啟動 timer；第一次 getDb() 才 lazy 初始化。
import type { TagCategory } from '@/api/types'
import { nowStr, todayTaipei } from './clock'
import type { MockDb, TableName, TagRow } from './schema'
import { buildSeed } from './seed/index'

export const MOCK_DB_VERSION = 1
const STORAGE_KEY = `cp_mock_db_v${MOCK_DB_VERSION}`

// 29 張表的完整清單；TS 會強制每張表都出現（缺一張即編譯錯誤）。
const TABLE_SET: Record<TableName, true> = {
  users: true,
  tags: true,
  user_tags: true,
  invitations: true,
  connections: true,
  messages: true,
  blocks: true,
  reports: true,
  saved_users: true,
  badges: true,
  posts: true,
  post_tags: true,
  post_likes: true,
  post_comments: true,
  saved_posts: true,
  communities: true,
  community_tags: true,
  community_members: true,
  community_join_requests: true,
  community_announcements: true,
  community_messages: true,
  community_goals: true,
  goal_items: true,
  goal_item_completions: true,
  events: true,
  event_tags: true,
  event_rsvps: true,
  calendar_entries: true,
  exchange_records: true,
}
export const TABLE_NAMES = Object.keys(TABLE_SET) as TableName[]

let current: MockDb | null = null
let warnedQuota = false
// seed 建構期間為 true；此時呼叫 getDb() 會遞迴，直接拋出清楚的錯誤
let building = false

function buildGuarded(): MockDb {
  building = true
  try {
    return buildSeed()
  } finally {
    building = false
  }
}

/** 空資料庫（給 seed 單元測試與 buildSeed 起手）。 */
export function emptyDb(): MockDb {
  const seq = {} as Record<TableName, number>
  for (const t of TABLE_NAMES) seq[t] = 1
  return {
    version: MOCK_DB_VERSION,
    seeded_on: todayTaipei(),
    seq,
    users: [],
    tags: [],
    user_tags: [],
    invitations: [],
    connections: [],
    messages: [],
    blocks: [],
    reports: [],
    saved_users: [],
    badges: [],
    posts: [],
    post_tags: [],
    post_likes: [],
    post_comments: [],
    saved_posts: [],
    communities: [],
    community_tags: [],
    community_members: [],
    community_join_requests: [],
    community_announcements: [],
    community_messages: [],
    community_goals: [],
    goal_items: [],
    goal_item_completions: [],
    events: [],
    event_tags: [],
    event_rsvps: [],
    calendar_entries: [],
    exchange_records: [],
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

function resetRequested(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('mock_reset') === '1'
}

/** 寫回 localStorage。test 模式不寫；超過容量時只警告一次，之後只存在記憶體。 */
export function persist(): void {
  if (!current || import.meta.env.MODE === 'test') return
  const s = storage()
  if (!s) return
  try {
    s.setItem(STORAGE_KEY, JSON.stringify(current))
  } catch (err) {
    if (!warnedQuota) {
      warnedQuota = true
      console.warn('[mock] localStorage 容量不足，資料只保留在記憶體', err)
    }
  }
}

function loadOrBuild(): MockDb {
  const s = storage()
  if (s && resetRequested()) s.removeItem(STORAGE_KEY)
  const raw = s?.getItem(STORAGE_KEY) ?? null
  if (raw) {
    try {
      const saved = JSON.parse(raw) as MockDb
      // 版本相同且 seed 日期是今天才沿用（活動的相對時間永遠新鮮）
      if (saved.version === MOCK_DB_VERSION && saved.seeded_on === todayTaipei()) return saved
    } catch {
      // 壞掉的儲存值：忽略，改用重新 seed
    }
  }
  return buildGuarded()
}

/** 第一次呼叫時初始化；之後回傳同一份記憶體資料庫。 */
export function getDb(): MockDb {
  if (building) throw new Error('seed 內請明確傳入 db')
  if (!current) {
    current = loadOrBuild()
    persist()
  }
  return current
}

/** 重設為初始 demo 資料並寫回儲存。 */
export function resetMockDb(): void {
  current = buildGuarded()
  persist()
}

/** 取得某表的下一個自增 id。預設使用全域 db；seed 建立新資料庫時請明確傳入 db。 */
export function nextId(table: TableName, db: MockDb = getDb()): number {
  const id = db.seq[table]
  db.seq[table] = id + 1
  return id
}

/** 取得或建立標籤（同 category、name_key 相同即重用；name_key＝trim＋小寫，spec §4.2）。 */
export function ensureTag(db: MockDb, category: TagCategory, name: string): TagRow {
  const trimmed = name.trim()
  const key = trimmed.toLowerCase()
  const existing = db.tags.find((t) => t.category === category && t.name_key === key)
  if (existing) return existing
  const row: TagRow = {
    id: nextId('tags', db),
    name: trimmed,
    name_key: key,
    category,
    is_preset: false,
    created_by: null,
    created_at: nowStr(),
  }
  db.tags.push(row)
  return row
}
