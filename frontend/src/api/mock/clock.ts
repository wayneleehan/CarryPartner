// 台北時間（UTC+8，台灣無日光節約）。所有 mock 資料時間都經過這裡（spec §3.1、§12.9.3）。
// 不使用 Date 的 local 時區方法：改用「加上 8 小時後的 UTC 欄位」換算，與瀏覽器時區無關。
import type { DateStr, DateTimeStr } from '@/api/types'

const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000

function taipeiNow(): Date {
  return new Date(Date.now() + TAIPEI_OFFSET_MS)
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function formatDate(d: Date): DateStr {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

function formatTime(d: Date): string {
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

function parseDateTime(dt: DateTimeStr): Date {
  const [date, time] = dt.split('T')
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi, s] = time.split(':').map(Number)
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s ?? 0))
}

/** 目前台北時間，精確到秒，格式 `YYYY-MM-DDTHH:mm:ss`。 */
export function nowStr(): DateTimeStr {
  const d = taipeiNow()
  return `${formatDate(d)}T${formatTime(d)}`
}

/** 今天的台北日期 `YYYY-MM-DD`。 */
export function todayTaipei(): DateStr {
  return formatDate(taipeiNow())
}

/** 今天（台北）往後 `dayOffset` 天的日期加上 `hhmm`（`HH:mm` 或 `HH:mm:ss`）。 */
export function at(dayOffset: number, hhmm: string): DateTimeStr {
  const base = parseDateTime(`${todayTaipei()}T00:00:00`)
  base.setUTCDate(base.getUTCDate() + dayOffset)
  const time = hhmm.length === 5 ? `${hhmm}:00` : hhmm
  return `${formatDate(base)}T${time}`
}

/** 加減分鐘，結果仍是台北 naive 字串。 */
export function addMinutes(dt: DateTimeStr, n: number): DateTimeStr {
  const d = parseDateTime(dt)
  d.setUTCMinutes(d.getUTCMinutes() + n)
  return `${formatDate(d)}T${formatTime(d)}`
}
