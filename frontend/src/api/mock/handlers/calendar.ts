// 行事曆、交流紀錄、計數 handler（spec §7.12、§11）。
import type { CalendarApi } from '@/api/contracts'
import type {
  CalendarEntryIn,
  CalendarEntryOut,
  CalendarItem,
  DateStr,
  DateTimeStr,
  ExchangeCreateIn,
} from '@/api/types'
import { requireMe } from '../context'
import { nowStr } from '../clock'
import { getDb, nextId } from '../db'
import { findConflicts } from '../logic/conflicts'
import type { CalendarEntryRow, ExchangeRecordRow, MockDb } from '../schema'
import { isConnected } from '../serializers/base'
import {
  calendarItemFromEntry,
  calendarItemsFor,
  canViewCommunityContent,
  counters,
  exchangeRecord,
} from '../serializers/content'
import { fail, read, write } from '../respond'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RANGE_DAYS = 62

function dateMs(d: DateStr): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return NaN
  return Date.parse(`${d}T00:00:00Z`)
}

/** §7.12 GET /api/calendar：含頭含尾，最多 62 天；end 早於 start 也視為範圍錯誤。 */
function assertDateRange(start: DateStr, end: DateStr): void {
  const s = dateMs(start)
  const e = dateMs(end)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) {
    fail(422, 'invalid_range', '日期範圍錯誤')
  }
  const days = (e - s) / DAY_MS + 1
  if (days > MAX_RANGE_DAYS) fail(422, 'invalid_range', '日期範圍最多 62 天')
}

/** §7.12 時間區間：end 必須晚於 start。 */
function assertTimeRange(startAt: DateTimeStr, endAt: DateTimeStr): void {
  if (endAt <= startAt) fail(422, 'invalid_time_range', '結束時間必須晚於開始時間')
}

/** 必填文字欄位：strip 後為空 → 422 validation_error（spec §3.4）。 */
function cleanText(value: string): string {
  const t = value.trim()
  if (!t) fail(422, 'validation_error', '輸入資料格式錯誤')
  return t
}

/** partner 必須已連結（spec §7.12）；null／未提供視為不指定對象。 */
function assertPartnerConnected(
  db: MockDb,
  me: number,
  partnerId: number | null | undefined,
  detail: string,
): void {
  if (partnerId === null || partnerId === undefined) return
  if (!isConnected(db, me, partnerId)) fail(403, 'not_connected', detail)
}

/** §11.2 範圍過濾：start 在 [範圍開頭, 範圍結尾] 內，或橫跨範圍（start_at < 範圍結尾 且 end_at > 範圍開頭）。 */
function inRange(item: CalendarItem, start: DateStr, end: DateStr): boolean {
  const rangeStart = `${start}T00:00:00`
  const rangeEnd = `${end}T23:59:59`
  const startsInside = item.start_at >= rangeStart && item.start_at <= rangeEnd
  const spans = item.start_at < rangeEnd && item.end_at > rangeStart
  return startsInside || spans
}

function conflictsFor(
  db: MockDb,
  me: number,
  startAt: DateTimeStr,
  endAt: DateTimeStr,
  exclude?: { event_id?: number; entry_id?: number },
): CalendarItem[] {
  return findConflicts(calendarItemsFor(db, me), startAt, endAt, exclude)
}

function entryOut(db: MockDb, me: number, row: CalendarEntryRow): CalendarEntryOut {
  return {
    entry: calendarItemFromEntry(db, row),
    conflicts: conflictsFor(db, me, row.start_at, row.end_at, { entry_id: row.id }),
  }
}

function ownEntry(db: MockDb, me: number, id: number): CalendarEntryRow {
  const row = db.calendar_entries.find((c) => c.id === id && c.user_id === me)
  if (!row) fail(404, 'not_found', '找不到行程')
  return row
}

function byHappenedDesc(a: ExchangeRecordRow, b: ExchangeRecordRow): number {
  if (a.happened_at !== b.happened_at) return a.happened_at > b.happened_at ? -1 : 1
  return b.id - a.id
}

export const calendarMock: CalendarApi = {
  getCalendar: ({ start, end }) =>
    read(() => {
      const db = getDb()
      const me = requireMe().id
      assertDateRange(start, end)
      return calendarItemsFor(db, me).filter((item) => inRange(item, start, end))
    }),

  checkConflicts: (p) =>
    read(() => {
      const db = getDb()
      const me = requireMe().id
      assertTimeRange(p.start_at, p.end_at)
      return conflictsFor(db, me, p.start_at, p.end_at, {
        event_id: p.exclude_event_id,
        entry_id: p.exclude_entry_id,
      })
    }),

  createCalendarEntry: (b: CalendarEntryIn) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const title = cleanText(b.title)
      assertTimeRange(b.start_at, b.end_at)
      assertPartnerConnected(db, me, b.partner_id, '建立連結後才能安排交流')
      const row: CalendarEntryRow = {
        id: nextId('calendar_entries', db),
        user_id: me,
        title,
        kind: b.kind,
        start_at: b.start_at,
        end_at: b.end_at,
        location: b.location ?? '',
        note: b.note ?? '',
        partner_id: b.partner_id ?? null,
        created_at: nowStr(),
      }
      db.calendar_entries.push(row)
      return entryOut(db, me, row)
    }),

  updateCalendarEntry: (id: number, b: Partial<CalendarEntryIn>) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = ownEntry(db, me, id)
      const next = {
        title: b.title === undefined ? row.title : cleanText(b.title),
        kind: b.kind ?? row.kind,
        start_at: b.start_at ?? row.start_at,
        end_at: b.end_at ?? row.end_at,
        location: b.location ?? row.location,
        note: b.note ?? row.note,
        partner_id: b.partner_id === undefined ? row.partner_id : b.partner_id,
      }
      assertTimeRange(next.start_at, next.end_at)
      if (b.partner_id !== undefined) {
        assertPartnerConnected(db, me, b.partner_id, '建立連結後才能安排交流')
      }
      Object.assign(row, next)
      return entryOut(db, me, row)
    }),

  deleteCalendarEntry: (id: number) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = ownEntry(db, me, id)
      db.calendar_entries.splice(db.calendar_entries.indexOf(row), 1)
    }),

  listExchanges: () =>
    read(() => {
      const db = getDb()
      const me = requireMe().id
      return db.exchange_records
        .filter((x) => x.user_id === me || x.partner_id === me)
        .sort(byHappenedDesc)
        .map((x) => exchangeRecord(db, me, x))
    }),

  createExchange: (b: ExchangeCreateIn) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const title = cleanText(b.title)
      assertPartnerConnected(db, me, b.partner_id, '建立連結後才能記錄交流')
      if (b.happened_at > nowStr()) fail(422, 'future_time', '交流時間不能晚於現在')
      const eventId = b.event_id ?? null
      if (eventId !== null) {
        const event = db.events.find((e) => e.id === eventId)
        const visible =
          event !== undefined &&
          (event.community_id === null || canViewCommunityContent(db, me, event.community_id))
        if (!event || !visible) fail(404, 'event_not_found', '找不到活動')
        const participates =
          event.host_id === me ||
          db.event_rsvps.some((r) => r.event_id === event.id && r.user_id === me && r.status === 'going')
        if (!participates) fail(403, 'not_participant', '只有參加者才能關聯此活動')
      }
      const row: ExchangeRecordRow = {
        id: nextId('exchange_records', db),
        user_id: me,
        partner_id: b.partner_id ?? null,
        event_id: eventId,
        title,
        happened_at: b.happened_at,
        note: b.note ?? '',
        created_at: nowStr(),
      }
      db.exchange_records.push(row)
      return exchangeRecord(db, me, row)
    }),

  deleteExchange: (id: number) =>
    write(() => {
      const db = getDb()
      const me = requireMe().id
      const row = db.exchange_records.find((x) => x.id === id && x.user_id === me)
      if (!row) fail(404, 'not_found', '找不到交流紀錄')
      db.exchange_records.splice(db.exchange_records.indexOf(row), 1)
    }),

  getCounters: () =>
    read(() => {
      const db = getDb()
      const me = requireMe().id
      return counters(db, me)
    }),
}
