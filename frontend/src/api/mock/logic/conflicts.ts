import type { CalendarItem, DateTimeStr } from '@/api/types'

/**
 * 時間衝突判定（spec §11）。純函式，不碰 db。
 * 時間一律為 'YYYY-MM-DDTHH:mm:ss'（台北時間、無時區），直接用字串比較即可。
 */

/** §11.2：[s1, e1) 與 [s2, e2) 重疊 ⇔ s1 < e2 且 s2 < e1；首尾相接不算。 */
export function overlaps(
  aStart: DateTimeStr,
  aEnd: DateTimeStr,
  bStart: DateTimeStr,
  bEnd: DateTimeStr,
): boolean {
  return aStart < bEnd && bStart < aEnd
}

/**
 * §11.1：行程集合。entry 一律算；event 只有我是主辦人或我的 RSVP 為 going 才算。
 * maybe 不算衝突來源。
 */
export function isCommitment(item: CalendarItem): boolean {
  if (item.source === 'entry') return true
  return item.is_host || item.rsvp_status === 'going'
}

/**
 * 找出與 [start_at, end_at) 衝突的行程，依 start_at 舊→新排序。
 * exclude 依 source 區分：event_id 只排除 source=event 的項目、entry_id 只排除 source=entry 的項目，
 * 避免活動 id 與自訂行程 id 相同時誤排除。
 * 不修改傳入的 items 陣列。
 */
export function findConflicts(
  items: CalendarItem[],
  start_at: DateTimeStr,
  end_at: DateTimeStr,
  exclude?: { event_id?: number; entry_id?: number },
): CalendarItem[] {
  return items
    .filter((item) => isCommitment(item))
    .filter((item) => !isExcluded(item, exclude))
    .filter((item) => overlaps(item.start_at, item.end_at, start_at, end_at))
    .slice()
    .sort((a, b) => (a.start_at < b.start_at ? -1 : a.start_at > b.start_at ? 1 : 0))
}

function isExcluded(item: CalendarItem, exclude?: { event_id?: number; entry_id?: number }): boolean {
  if (!exclude) return false
  if (item.source === 'event' && exclude.event_id !== undefined && item.id === exclude.event_id) return true
  if (item.source === 'entry' && exclude.entry_id !== undefined && item.id === exclude.entry_id) return true
  return false
}
