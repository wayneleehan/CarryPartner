// 行事曆、交流紀錄、計數（backend plan T9）。衝突在 client 計算：只涉及自己的行程（§1.4）。
import type { CalendarApi } from '../contracts'
import { ApiError } from '../errors'
import { findConflicts } from '../mock/logic/conflicts'
import type { CalendarEntryOut, CalendarItem, Counters, DateStr, DateTimeStr, ExchangeRecord } from '../types'
import { callRpc } from './rpc'

const DAY_MS = 24 * 60 * 60 * 1000
const MAX_RANGE_DAYS = 62

function dateMs(d: DateStr): number {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00:00Z`) : NaN
}

function assertDateRange(start: DateStr, end: DateStr): void {
  const s = dateMs(start)
  const e = dateMs(end)
  if (!Number.isFinite(s) || !Number.isFinite(e) || e < s) {
    throw new ApiError(422, 'invalid_range', '日期範圍錯誤')
  }
  if ((e - s) / DAY_MS + 1 > MAX_RANGE_DAYS) throw new ApiError(422, 'invalid_range', '日期範圍最多 62 天')
}

function window(start: DateTimeStr, end: DateTimeStr): Promise<CalendarItem[]> {
  return callRpc<CalendarItem[]>('api_calendar_window', { p_start: start, p_end: end })
}

/** 與 [start_at, end_at) 衝突的行程（依 start_at 舊→新）；exclude 依 source 區分（mock/logic/conflicts）。 */
export async function conflictsFor(
  start_at: DateTimeStr,
  end_at: DateTimeStr,
  exclude?: { event_id?: number; entry_id?: number },
): Promise<CalendarItem[]> {
  return findConflicts(await window(start_at, end_at), start_at, end_at, exclude)
}

async function entryOut(entry: CalendarItem): Promise<CalendarEntryOut> {
  return { entry, conflicts: await conflictsFor(entry.start_at, entry.end_at, { entry_id: entry.id }) }
}

export const calendarSupabase: CalendarApi = {
  async getCalendar({ start, end }) {
    assertDateRange(start, end)
    return window(`${start}T00:00:00`, `${end}T23:59:59`)
  },

  async checkConflicts(p) {
    if (p.end_at <= p.start_at) throw new ApiError(422, 'invalid_time_range', '結束時間必須晚於開始時間')
    return conflictsFor(p.start_at, p.end_at, { event_id: p.exclude_event_id, entry_id: p.exclude_entry_id })
  },

  async createCalendarEntry(b) {
    return entryOut(await callRpc<CalendarItem>('api_create_calendar_entry', { p_body: b }))
  },

  async updateCalendarEntry(id, b) {
    return entryOut(await callRpc<CalendarItem>('api_update_calendar_entry', { p_id: id, p_body: b }))
  },

  async deleteCalendarEntry(id) {
    await callRpc('api_delete_calendar_entry', { p_id: id })
  },

  listExchanges: () => callRpc<ExchangeRecord[]>('api_list_exchanges'),
  createExchange: (b) => callRpc<ExchangeRecord>('api_create_exchange', { p_body: b }),

  async deleteExchange(id) {
    await callRpc('api_delete_exchange', { p_id: id })
  },

  getCounters: () => callRpc<Counters>('api_get_counters'),
}
