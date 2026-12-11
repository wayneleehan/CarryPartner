// 日期時間格式化（spec §12.7）。
// 後端與前端的 DateTimeStr 皆為台北時間、無時區字串；dayjs 以瀏覽器本地時間解析（瀏覽器即台北）。
import dayjs from 'dayjs'

const WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六']
const MONTHS_EN = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]

type DateInput = string | Date

/** 星期單字：'一'…'六'、'日' */
export function weekdayZh(input: DateInput): string {
  return WEEKDAYS_ZH[dayjs(input).day()]
}

/** 月份縮寫大寫：'JAN'…'DEC' */
export function monthAbbr(input: DateInput): string {
  return MONTHS_EN[dayjs(input).month()]
}

/** `M/D（週X）HH:mm` */
export function formatDateTime(input: DateInput): string {
  const d = dayjs(input)
  return `${d.month() + 1}/${d.date()}（週${weekdayZh(d.toDate())}）${d.format('HH:mm')}`
}

/**
 * 同一天：`M/D（週X）HH:mm–HH:mm`；跨日：`formatDateTime(start)–formatDateTime(end)`。
 */
export function formatTimeRange(start: DateInput, end: DateInput): string {
  const s = dayjs(start)
  const e = dayjs(end)
  if (s.isSame(e, 'day')) {
    return `${formatDateTime(s.toDate())}–${e.format('HH:mm')}`
  }
  return `${formatDateTime(s.toDate())}–${formatDateTime(e.toDate())}`
}

/**
 * 相對時間：剛剛（<1 分鐘，含未來）／N 分鐘前（<60 分）／N 小時前（<24 小時）／
 * N 天前（<7 天）／M/D（更早）。
 */
export function fromNow(input: DateInput): string {
  const d = dayjs(input)
  const diffMs = dayjs().diff(d)
  const minutes = Math.floor(diffMs / 60_000)
  if (minutes < 1) return '剛剛'
  if (minutes < 60) return `${minutes} 分鐘前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小時前`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days} 天前`
  return `${d.month() + 1}/${d.date()}`
}
