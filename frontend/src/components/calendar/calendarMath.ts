// 個人行事曆的純函式（spec §11、§12.2 /me/calendar）。
// 所有日期皆為台北時間、無時區字串：DateStr 'YYYY-MM-DD'、DateTimeStr 'YYYY-MM-DDTHH:mm:ss'。
// 比較一律用字串（同格式、字典序即時間序），不經過 Date，避免時區位移。
import dayjs from 'dayjs'
import type { CalendarItem, DateStr, DateTimeStr } from '@/api/types'

/** 週一開始的星期標頭 */
export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const

/** 月曆固定 6 週（42 格），與月份長短、起始星期無關，版面高度穩定 */
export const MATRIX_WEEKS = 6

/** 項目的視覺類型（spec §12.2：活動＝霧藍、自訂讀書＝深藍外框、交流＝黑外框） */
export type ItemVariant = 'event' | 'study' | 'exchange' | 'other'

/** 只需要時間區間的最小形狀，方便測試與重用 */
export interface TimeSpan {
  start_at: DateTimeStr
  end_at: DateTimeStr
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

/** 目前台北日期（瀏覽器即台北）的 DateStr */
export function todayStr(): DateStr {
  return dayjs().format('YYYY-MM-DD')
}

/** 把 'YYYY-MM' 往前後移動 n 個月，回傳 'YYYY-MM' */
export function shiftMonth(ym: string, delta: number): string {
  return dayjs(`${ym}-01`).add(delta, 'month').format('YYYY-MM')
}

/** 'YYYY-MM' → 標題文字「{YYYY} 年 {M} 月」 */
export function monthTitle(ym: string): string {
  const d = dayjs(`${ym}-01`)
  return `${d.year()} 年 ${d.month() + 1} 月`
}

/** 'YYYY-MM-DD' → 'M/D（週X）' */
export function dateLabel(date: DateStr): string {
  const d = dayjs(date)
  return `${d.month() + 1}/${d.date()}（週${WEEKDAY_LABELS[(d.day() + 6) % 7]}）`
}

/**
 * 月矩陣：週一開始、固定 6 週（42 天）。`month` 為 1–12。
 * 第一格是該月 1 號所在週的週一（可能落在上個月），最後一格可能落在下個月。
 */
export function monthMatrix(year: number, month: number): DateStr[][] {
  const first = dayjs(`${year}-${pad2(month)}-01`)
  const offset = (first.day() + 6) % 7 // 週一 = 0 … 週日 = 6
  const start = first.subtract(offset, 'day')
  const rows: DateStr[][] = []
  for (let w = 0; w < MATRIX_WEEKS; w += 1) {
    const row: DateStr[] = []
    for (let d = 0; d < 7; d += 1) {
      row.push(start.add(w * 7 + d, 'day').format('YYYY-MM-DD'))
    }
    rows.push(row)
  }
  return rows
}

/** 矩陣的首尾日期（含頭含尾），用於 `GET /api/calendar?start&end` */
export function matrixRange(matrix: DateStr[][]): { start: DateStr; end: DateStr } {
  const flat = matrix.flat()
  return { start: flat[0], end: flat[flat.length - 1] }
}

/** 某日的 00:00:00（DateTimeStr） */
export function dayStart(date: DateStr): DateTimeStr {
  return `${date}T00:00:00`
}

/** 某日的次日 00:00:00（區間上界，不含） */
export function nextDayStart(date: DateStr): DateTimeStr {
  return dayStart(dayjs(date).add(1, 'day').format('YYYY-MM-DD'))
}

/**
 * 依日期分組：每格都列出「與該日有重疊」的項目。跨日項目會出現在它經過的每一天。
 * 區間判定採半開區間：項目 [start, end) 與日 [day 00:00, 次日 00:00) 重疊 ⇔ start < 次日 且 end > 當日。
 * 同一天內依 start_at 由早到晚排序。
 */
export function itemsByDay(
  items: CalendarItem[],
  matrix: DateStr[][],
): Record<DateStr, CalendarItem[]> {
  const sorted = [...items].sort((a, b) => compareTime(a.start_at, b.start_at))
  const result: Record<DateStr, CalendarItem[]> = {}
  for (const date of matrix.flat()) {
    const from = dayStart(date)
    const to = nextDayStart(date)
    result[date] = sorted.filter((it) => it.start_at < to && it.end_at > from)
  }
  return result
}

/**
 * 與 [fromDate 00:00, toDate 次日 00:00) 重疊的項目，依開始時間排序（議程的「整月」範圍用）。
 */
export function itemsOverlappingDays(
  items: CalendarItem[],
  fromDate: DateStr,
  toDate: DateStr,
): CalendarItem[] {
  const from = dayStart(fromDate)
  const to = nextDayStart(toDate)
  return items
    .filter((it) => it.start_at < to && it.end_at > from)
    .sort((a, b) => compareTime(a.start_at, b.start_at))
}

/**
 * 議程用分組：依 start_at 的日期分組（跨日項目只列在開始那天），日期由早到晚，組內依開始時間排序。
 */
export function groupByStartDate(items: CalendarItem[]): { date: DateStr; items: CalendarItem[] }[] {
  const sorted = [...items].sort((a, b) => compareTime(a.start_at, b.start_at))
  const groups: { date: DateStr; items: CalendarItem[] }[] = []
  for (const it of sorted) {
    const date = it.start_at.slice(0, 10)
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.items.push(it)
    else groups.push({ date, items: [it] })
  }
  return groups
}

/**
 * 時間區間重疊（spec §11.2）：`[s1, e1)` 與 `[s2, e2)` 重疊 ⇔ `s1 < e2 and s2 < e1`。
 * 首尾相接（10:00 結束、10:00 開始）不算重疊。
 */
export function overlaps(a: TimeSpan, b: TimeSpan): boolean {
  return a.start_at < b.end_at && b.start_at < a.end_at
}

/** 項目的視覺類型：活動、自訂讀書、已安排的交流、其他 */
export function itemVariant(item: CalendarItem): ItemVariant {
  if (item.source === 'event') return 'event'
  if (item.kind === 'study') return 'study'
  if (item.kind === 'exchange') return 'exchange'
  return 'other'
}

/** 時間標籤：同一天 `HH:mm–HH:mm`；跨日 `M/D HH:mm–M/D HH:mm` */
export function timeLabel(item: TimeSpan): string {
  const sDate = item.start_at.slice(0, 10)
  const eDate = item.end_at.slice(0, 10)
  const sTime = item.start_at.slice(11, 16)
  const eTime = item.end_at.slice(11, 16)
  if (sDate === eDate) return `${sTime}–${eTime}`
  return `${dayjs(sDate).format('M/D')} ${sTime}–${dayjs(eDate).format('M/D')} ${eTime}`
}

function compareTime(a: DateTimeStr, b: DateTimeStr): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}
