import type { EventsApi } from '@/api/contracts'
import type {
  CalendarItem,
  DateTimeStr,
  EventQuery,
  EventSummary,
  Page,
  RsvpStatus,
  TagCategory,
  TagInput,
} from '@/api/types'
import { requireMe } from '../context'
import { nowStr } from '../clock'
import { ensureTag, getDb, nextId } from '../db'
import { findConflicts } from '../logic/conflicts'
import { rsvpError } from '../logic/events'
import type { EventRow, MockDb, TagRow } from '../schema'
import { calendarItemsFor, canViewCommunityContent, eventDetail, eventSummary } from '../serializers/content'
import { fail, paginate, read, write } from '../respond'

// 活動標籤允許的類別（spec §7.11）。
const EVENT_TAG_CATEGORIES: ReadonlySet<string> = new Set(['course', 'skill', 'sport', 'language', 'interest'])
// 每個活動標籤數量上限（spec §7.0.3）。
const MAX_EVENT_TAGS = 10
const RSVP_STATUSES: readonly RsvpStatus[] = ['going', 'maybe', 'not_going']

/** 我看得到的活動：獨立活動，或社群活動且社群公開／我是成員（spec §7.11）。 */
function isVisible(db: MockDb, meId: number, row: EventRow): boolean {
  return row.community_id === null || canViewCommunityContent(db, meId, row.community_id)
}

/** 取得我看得到的活動；不存在或私密社群非成員一律 404（spec §7.11）。 */
function visibleEventOrFail(db: MockDb, meId: number, id: number): EventRow {
  const row = db.events.find((e) => e.id === id)
  if (!row || !isVisible(db, meId, row)) fail(404, 'event_not_found', '找不到活動')
  return row
}

function isMember(db: MockDb, meId: number, communityId: number): boolean {
  return db.community_members.some((m) => m.community_id === communityId && m.user_id === meId)
}

/** 時間與必填檢查（spec §7.11 建立／修改共用）。字串為台北 naive 時間，直接比較即可。 */
function checkEventFields(args: {
  start_at: DateTimeStr
  end_at: DateTimeStr
  rsvp_deadline: DateTimeStr | null
  location: string
  online_url: string
}): void {
  // 與 DB 一致：online_url 只收 http(s)（擋 javascript:／data: 等儲存型 XSS）
  if (args.online_url !== '' && !/^https?:\/\//i.test(args.online_url)) fail(422, 'validation_error', '輸入資料格式錯誤')
  if (args.end_at <= args.start_at) fail(422, 'invalid_time_range', '結束時間必須晚於開始時間')
  if (args.location === '' && args.online_url === '') fail(422, 'location_required', '請填寫地點或線上連結')
  if (args.rsvp_deadline !== null && args.rsvp_deadline > args.start_at) {
    fail(422, 'invalid_deadline', '報名截止時間不能晚於活動開始時間')
  }
}

/**
 * 驗證並解析活動標籤（spec §7.0.3）。先整批驗證、去重，全部通過後才建立／取得 tag 列，
 * 因此不合法的輸入不會留下任何副作用。
 */
function resolveEventTags(db: MockDb, inputs: TagInput[]): TagRow[] {
  const unique = new Map<string, { name: string; category: TagCategory }>()
  for (const input of inputs) {
    const name = input.name.trim()
    if (name.length === 0 || Array.from(name).length > 40) {
      fail(422, 'invalid_tag_name', '標籤名稱長度需為 1–40 字')
    }
    if (!EVENT_TAG_CATEGORIES.has(input.category)) {
      fail(422, 'invalid_tag_category', '標籤類別不合法')
    }
    unique.set(`${input.category}:${name.toLowerCase()}`, { name, category: input.category })
  }
  if (unique.size > MAX_EVENT_TAGS) fail(422, 'too_many_tags', '標籤數量上限為 10 個')
  return [...unique.values()].map((t) => ensureTag(db, t.category, t.name))
}

/** 整組取代活動標籤：先組好完整列表，再一次指派給 db.event_tags。 */
function replaceEventTags(db: MockDb, eventId: number, tags: TagRow[]): void {
  const next = tags.map((tag) => ({ event_id: eventId, tag_id: tag.id }))
  db.event_tags = [...db.event_tags.filter((et) => et.event_id !== eventId), ...next]
}

function listEventsImpl(db: MockDb, meId: number, q: EventQuery): Page<EventSummary> {
  const now = nowStr()
  const scope = q.scope ?? 'upcoming'
  const text = q.q?.trim().toLowerCase() ?? ''
  const isAttending = (row: EventRow): boolean => {
    const status = db.event_rsvps.find((r) => r.event_id === row.id && r.user_id === meId)?.status
    return status === 'going' || status === 'maybe'
  }

  const rows = db.events
    .filter((row) => isVisible(db, meId, row))
    .filter((row) => q.include_cancelled === true || row.status === 'active')
    .filter((row) => q.community_id == null || row.community_id === q.community_id)
    .filter((row) => {
      if (scope === 'upcoming') return row.end_at >= now
      if (scope === 'past') return row.end_at < now
      return true
    })
    .filter((row) => q.event_type === undefined || row.event_type === q.event_type)
    .filter(
      (row) =>
        text === '' || row.title.toLowerCase().includes(text) || row.description.toLowerCase().includes(text),
    )
    .filter((row) => {
      if (q.mine === 'hosting') return row.host_id === meId
      if (q.mine === 'attending') return row.host_id !== meId && isAttending(row)
      return true
    })
    .sort((a, b) => {
      const cmp = a.start_at < b.start_at ? -1 : a.start_at > b.start_at ? 1 : 0
      const ordered = scope === 'upcoming' ? cmp : -cmp
      return ordered !== 0 ? ordered : a.id - b.id
    })

  return paginate(
    rows.map((row) => eventSummary(db, meId, row)),
    q.page,
    q.page_size,
  )
}

export const eventsMock: EventsApi = {
  listEvents: (q) => read(() => listEventsImpl(getDb(), requireMe().id, q)),

  getEvent: (id) =>
    read(() => {
      const db = getDb()
      const me = requireMe().id
      return eventDetail(db, me, visibleEventOrFail(db, me, id))
    }),

  createEvent: (b) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const communityId = b.community_id ?? null
      if (communityId !== null && !isMember(db, me, communityId)) fail(403, 'not_member', '僅限社群成員')

      const title = b.title.trim()
      if (title === '') fail(422, 'validation_error', '輸入資料格式錯誤')
      const location = (b.location ?? '').trim()
      const onlineUrl = (b.online_url ?? '').trim()
      const rsvpDeadline = b.rsvp_deadline ?? null
      checkEventFields({
        start_at: b.start_at,
        end_at: b.end_at,
        rsvp_deadline: rsvpDeadline,
        location,
        online_url: onlineUrl,
      })
      // 所有驗證（含標籤）通過後才開始寫入 db，避免 422 留下孤兒活動。
      const tags = resolveEventTags(db, b.tags)

      const now = nowStr()
      const id = nextId('events', db)
      const row: EventRow = {
        id,
        community_id: communityId,
        host_id: me,
        title,
        description: b.description,
        event_type: b.event_type,
        start_at: b.start_at,
        end_at: b.end_at,
        location,
        online_url: onlineUrl,
        cover_url: b.cover_url ?? null,
        capacity: b.capacity ?? null,
        rsvp_deadline: rsvpDeadline,
        status: 'active',
        created_at: now,
        updated_at: now,
      }
      db.events.push(row)
      replaceEventTags(db, id, tags)
      // 主辦人自動報名（going）：寫入 rsvp 列，計數時不再特別處理。
      db.event_rsvps.push({ event_id: id, user_id: me, status: 'going', updated_at: now })
      return eventDetail(db, me, row)
    }),

  updateEvent: (id, b) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = visibleEventOrFail(db, me, id)
      if (!eventDetail(db, me, row).can_edit) fail(403, 'cannot_edit_event', '只有主辦人或社群管理員可以編輯活動')

      const title = b.title !== undefined ? b.title.trim() : row.title
      if (title === '') fail(422, 'validation_error', '輸入資料格式錯誤')
      const capacity = b.capacity !== undefined ? b.capacity : row.capacity
      if (capacity !== null && capacity < eventSummary(db, me, row).going_count) {
        fail(409, 'capacity_below_going', '名額不能少於目前報名人數')
      }
      const location = b.location !== undefined ? b.location.trim() : row.location
      const onlineUrl = b.online_url !== undefined ? b.online_url.trim() : row.online_url
      const startAt = b.start_at ?? row.start_at
      const endAt = b.end_at ?? row.end_at
      const rsvpDeadline = b.rsvp_deadline !== undefined ? b.rsvp_deadline : row.rsvp_deadline
      checkEventFields({
        start_at: startAt,
        end_at: endAt,
        rsvp_deadline: rsvpDeadline,
        location,
        online_url: onlineUrl,
      })
      // 標籤驗證也在任何 row 變動前完成。
      const tags = b.tags !== undefined ? resolveEventTags(db, b.tags) : null

      row.title = title
      row.description = b.description ?? row.description
      row.event_type = b.event_type ?? row.event_type
      row.start_at = startAt
      row.end_at = endAt
      row.location = location
      row.online_url = onlineUrl
      row.cover_url = b.cover_url !== undefined ? b.cover_url : row.cover_url
      row.capacity = capacity
      row.rsvp_deadline = rsvpDeadline
      row.updated_at = nowStr()
      if (tags !== null) replaceEventTags(db, id, tags)
      return eventDetail(db, me, row)
    }),

  cancelEvent: (id) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = visibleEventOrFail(db, me, id)
      if (!eventDetail(db, me, row).can_edit) fail(403, 'cannot_edit_event', '只有主辦人或社群管理員可以編輯活動')
      if (row.status === 'cancelled') fail(409, 'already_cancelled', '活動已取消')
      row.status = 'cancelled'
      row.updated_at = nowStr()
      return eventDetail(db, me, row)
    }),

  rsvpEvent: (id, b) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      if (!RSVP_STATUSES.includes(b.status)) fail(422, 'validation_error', '輸入資料格式錯誤')
      const row = visibleEventOrFail(db, me, id)
      const summary = eventSummary(db, me, row)
      const err = rsvpError({
        derived: { remaining: summary.remaining, is_full: summary.is_full, rsvp_open: summary.rsvp_open },
        currentStatus: summary.my_rsvp,
        newStatus: b.status,
        isHost: row.host_id === me,
      })
      if (err) fail(err.status, err.code, err.detail)

      const now = nowStr()
      const existing = db.event_rsvps.find((r) => r.event_id === id && r.user_id === me)
      if (existing) {
        existing.status = b.status
        existing.updated_at = now
      } else {
        db.event_rsvps.push({ event_id: id, user_id: me, status: b.status, updated_at: now })
      }

      // §11.3：going／maybe 才計算衝突，且排除此活動本身；not_going 一律 []。
      const conflicts: CalendarItem[] =
        b.status === 'not_going'
          ? []
          : findConflicts(calendarItemsFor(db, me), row.start_at, row.end_at, { event_id: id })
      return { event: eventDetail(db, me, row), conflicts }
    }),

  cancelRsvp: (id) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = visibleEventOrFail(db, me, id)
      const summary = eventSummary(db, me, row)
      const err = rsvpError({
        derived: { remaining: summary.remaining, is_full: summary.is_full, rsvp_open: summary.rsvp_open },
        currentStatus: summary.my_rsvp,
        newStatus: null,
        isHost: row.host_id === me,
      })
      if (err) fail(err.status, err.code, err.detail)
      db.event_rsvps = db.event_rsvps.filter((r) => !(r.event_id === id && r.user_id === me))
    }),
}
