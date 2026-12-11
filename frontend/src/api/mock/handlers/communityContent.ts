// 社群內容 mock handler：公告、社群聊天、目標（spec §7.10）。
import type { CommunityContentApi } from '@/api/contracts'
import type {
  Announcement,
  AnnouncementIn,
  AnnouncementUpdateIn,
  CommunityMessage,
  CursorPage,
  Goal,
  GoalCreateIn,
  GoalItemCreateIn,
  GoalUpdateIn,
  MessageCreateIn,
} from '@/api/types'
import { publish } from '../bus'
import { requireMe } from '../context'
import { nowStr } from '../clock'
import { getDb, nextId } from '../db'
import { cursorPage, fail, read, write } from '../respond'
import type {
  CommunityAnnouncementRow,
  CommunityGoalRow,
  CommunityMemberRow,
  CommunityRow,
  GoalItemRow,
  MockDb,
} from '../schema'
import {
  announcement,
  canViewCommunityContent,
  communityMessage,
  goal,
} from '../serializers/content'
import { scheduleCommunityReply } from '../realtime/communityScript'

const MESSAGE_MAX = 2000
const GOAL_ITEMS_MAX = 30

// ---------- 共用檢查 ----------

function invalidInput(): never {
  return fail(422, 'validation_error', '輸入資料格式錯誤')
}

/** 去頭尾空白後必須非空，否則 422。 */
function requireText(value: string | undefined): string {
  const trimmed = (value ?? '').trim()
  if (trimmed === '') invalidInput()
  return trimmed
}

function communityOr404(db: MockDb, communityId: number): CommunityRow {
  const c = db.communities.find((x) => x.id === communityId)
  if (!c) fail(404, 'community_not_found', '找不到社群')
  return c
}

function membershipOf(db: MockDb, communityId: number, userId: number): CommunityMemberRow | undefined {
  return db.community_members.find((m) => m.community_id === communityId && m.user_id === userId)
}

/** M：必須是成員（spec §7.10）。 */
function requireMember(db: MockDb, communityId: number, userId: number): CommunityMemberRow {
  const row = membershipOf(db, communityId, userId)
  if (!row) fail(403, 'not_member', '僅限社群成員')
  return row
}

/** A：owner 或 admin（spec §7.0.3 require_admin）。 */
function requireAdmin(db: MockDb, communityId: number, userId: number): void {
  const role = membershipOf(db, communityId, userId)?.role
  if (role !== 'owner' && role !== 'admin') fail(403, 'not_admin', '僅限社群管理員')
}

/** V：公開社群任何登入者、私密社群限成員（spec §7.10）。 */
function requireViewer(db: MockDb, communityId: number, userId: number): void {
  if (!canViewCommunityContent(db, userId, communityId)) fail(403, 'not_member', '僅限社群成員')
}

function memberUserIds(db: MockDb, communityId: number): number[] {
  return db.community_members.filter((m) => m.community_id === communityId).map((m) => m.user_id)
}

function goalOr404(db: MockDb, communityId: number, goalId: number): CommunityGoalRow {
  const g = db.community_goals.find((x) => x.id === goalId && x.community_id === communityId)
  if (!g) fail(404, 'goal_not_found', '找不到目標')
  return g
}

/** 項目必須屬於此社群的某個目標，否則 404 item_not_found。 */
function itemOr404(db: MockDb, communityId: number, itemId: number): GoalItemRow {
  const item = db.goal_items.find((x) => x.id === itemId)
  const goalInCommunity = item && db.community_goals.some((g) => g.id === item.goal_id && g.community_id === communityId)
  if (!item || !goalInCommunity) fail(404, 'item_not_found', '找不到項目')
  return item
}

/** 建立目標項目列（position 依序遞增，從 0 開始）。 */
function addItems(db: MockDb, goalId: number, titles: string[], startPosition: number): void {
  titles.forEach((title, i) => {
    db.goal_items.push({ id: nextId('goal_items', db), goal_id: goalId, title, position: startPosition + i })
  })
}

// ---------- 公告 ----------

function sortAnnouncements(rows: CommunityAnnouncementRow[]): CommunityAnnouncementRow[] {
  return [...rows].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
    return b.id - a.id
  })
}

function listAnnouncementsImpl(communityId: number): Announcement[] {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireViewer(db, communityId, me.id)
  const rows = db.community_announcements.filter((a) => a.community_id === communityId)
  return sortAnnouncements(rows).map((row) => announcement(db, row))
}

function createAnnouncementImpl(communityId: number, b: AnnouncementIn): Announcement {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const title = requireText(b.title)
  const body = requireText(b.body)
  const now = nowStr()
  const row: CommunityAnnouncementRow = {
    id: nextId('community_announcements', db),
    community_id: communityId,
    author_id: me.id,
    title,
    body,
    is_pinned: b.is_pinned ?? false,
    created_at: now,
    updated_at: now,
  }
  db.community_announcements.push(row)
  return announcement(db, row)
}

function updateAnnouncementImpl(communityId: number, announcementId: number, b: AnnouncementUpdateIn): Announcement {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const row = db.community_announcements.find((a) => a.id === announcementId && a.community_id === communityId)
  if (!row) fail(404, 'announcement_not_found', '找不到公告')
  if (b.title !== undefined) row.title = requireText(b.title)
  if (b.body !== undefined) row.body = requireText(b.body)
  if (b.is_pinned !== undefined) row.is_pinned = b.is_pinned
  row.updated_at = nowStr()
  return announcement(db, row)
}

function deleteAnnouncementImpl(communityId: number, announcementId: number): void {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const exists = db.community_announcements.some((a) => a.id === announcementId && a.community_id === communityId)
  if (!exists) fail(404, 'announcement_not_found', '找不到公告')
  db.community_announcements = db.community_announcements.filter((a) => a.id !== announcementId)
}

// ---------- 社群聊天 ----------

function listMessagesImpl(communityId: number, p?: { before_id?: number; limit?: number }): CursorPage<CommunityMessage> {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireMember(db, communityId, me.id)
  const rows = db.community_messages.filter((m) => m.community_id === communityId)
  const page = cursorPage(rows, p?.before_id, p?.limit)
  return { items: page.items.map((row) => communityMessage(db, row)), has_more: page.has_more }
}

async function sendMessageImpl(communityId: number, b: MessageCreateIn): Promise<CommunityMessage> {
  const { message, recipients } = await write(() => {
    const me = requireMe()
    const db = getDb()
    communityOr404(db, communityId)
    requireMember(db, communityId, me.id)
    const body = b.body.trim()
    if (body === '' || body.length > MESSAGE_MAX) invalidInput()
    const row = {
      id: nextId('community_messages', db),
      community_id: communityId,
      sender_id: me.id,
      body,
      created_at: nowStr(),
    }
    db.community_messages.push(row)
    return { message: communityMessage(db, row), recipients: memberUserIds(db, communityId) }
  })
  // 推播在 db 寫入（write 內的 persist）之後；包含發送者本人，前端依 id 去重。
  publish(recipients, { type: 'community.message', data: { message } })
  scheduleCommunityReply(communityId, message.sender.id)
  return message
}

// ---------- 目標 ----------

function listGoalsImpl(communityId: number): Goal[] {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireMember(db, communityId, me.id)
  return db.community_goals
    .filter((g) => g.community_id === communityId)
    .sort((a, b) => (a.created_at !== b.created_at ? (a.created_at < b.created_at ? 1 : -1) : b.id - a.id))
    .map((g) => goal(db, me.id, g.id))
}

function createGoalImpl(communityId: number, b: GoalCreateIn): Goal {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const title = requireText(b.title)
  const items = b.items ?? []
  if (items.length > GOAL_ITEMS_MAX) invalidInput()
  const itemTitles = items.map((t) => requireText(t))
  const goalId = nextId('community_goals', db)
  db.community_goals.push({
    id: goalId,
    community_id: communityId,
    title,
    description: b.description?.trim() ?? '',
    due_date: b.due_date ?? null,
    created_by: me.id,
    created_at: nowStr(),
  })
  addItems(db, goalId, itemTitles, 0)
  return goal(db, me.id, goalId)
}

function updateGoalImpl(communityId: number, goalId: number, b: GoalUpdateIn): Goal {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const row = goalOr404(db, communityId, goalId)
  if (b.title !== undefined) row.title = requireText(b.title)
  if (b.description !== undefined) row.description = b.description.trim()
  if (b.due_date !== undefined) row.due_date = b.due_date
  return goal(db, me.id, row.id)
}

function deleteGoalImpl(communityId: number, goalId: number): void {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  goalOr404(db, communityId, goalId)
  const itemIds = new Set(db.goal_items.filter((i) => i.goal_id === goalId).map((i) => i.id))
  db.goal_item_completions = db.goal_item_completions.filter((c) => !itemIds.has(c.item_id))
  db.goal_items = db.goal_items.filter((i) => i.goal_id !== goalId)
  db.community_goals = db.community_goals.filter((g) => g.id !== goalId)
}

function addGoalItemImpl(communityId: number, goalId: number, b: GoalItemCreateIn): Goal {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  goalOr404(db, communityId, goalId)
  const title = requireText(b.title)
  const existing = db.goal_items.filter((i) => i.goal_id === goalId)
  const nextPosition = existing.reduce((max, i) => Math.max(max, i.position), -1) + 1
  addItems(db, goalId, [title], nextPosition)
  return goal(db, me.id, goalId)
}

function deleteGoalItemImpl(communityId: number, itemId: number): Goal {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireAdmin(db, communityId, me.id)
  const item = itemOr404(db, communityId, itemId)
  db.goal_item_completions = db.goal_item_completions.filter((c) => c.item_id !== itemId)
  db.goal_items = db.goal_items.filter((i) => i.id !== itemId)
  return goal(db, me.id, item.goal_id)
}

function setCompletionImpl(communityId: number, itemId: number, done: boolean): Goal {
  const me = requireMe()
  const db = getDb()
  communityOr404(db, communityId)
  requireMember(db, communityId, me.id)
  const item = itemOr404(db, communityId, itemId)
  const has = db.goal_item_completions.some((c) => c.item_id === itemId && c.user_id === me.id)
  if (done && !has) {
    db.goal_item_completions.push({ item_id: itemId, user_id: me.id, completed_at: nowStr() })
  } else if (!done && has) {
    db.goal_item_completions = db.goal_item_completions.filter((c) => !(c.item_id === itemId && c.user_id === me.id))
  }
  return goal(db, me.id, item.goal_id)
}

export const communityContentMock: CommunityContentApi = {
  listAnnouncements: (cid) => read(() => listAnnouncementsImpl(cid)),
  createAnnouncement: (cid, b) => write(() => createAnnouncementImpl(cid, b)),
  updateAnnouncement: (cid, aid, b) => write(() => updateAnnouncementImpl(cid, aid, b)),
  deleteAnnouncement: (cid, aid) => write(() => deleteAnnouncementImpl(cid, aid)),
  listCommunityMessages: (cid, p) => read(() => listMessagesImpl(cid, p)),
  sendCommunityMessage: (cid, b) => sendMessageImpl(cid, b),
  listGoals: (cid) => read(() => listGoalsImpl(cid)),
  createGoal: (cid, b) => write(() => createGoalImpl(cid, b)),
  updateGoal: (cid, gid, b) => write(() => updateGoalImpl(cid, gid, b)),
  deleteGoal: (cid, gid) => write(() => deleteGoalImpl(cid, gid)),
  addGoalItem: (cid, gid, b) => write(() => addGoalItemImpl(cid, gid, b)),
  deleteGoalItem: (cid, itemId) => write(() => deleteGoalItemImpl(cid, itemId)),
  completeGoalItem: (cid, itemId) => write(() => setCompletionImpl(cid, itemId, true)),
  uncompleteGoalItem: (cid, itemId) => write(() => setCompletionImpl(cid, itemId, false)),
}
