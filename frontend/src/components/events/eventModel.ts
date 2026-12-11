// 活動表單的純邏輯：表單狀態、驗證、送出格式（DateTimeStr）、路由參數解析、依日期分組（spec §4.7、§7.11、§11.3）。
// 不含任何 UI；EventEditorView、EventList 與測試共用。
import type {
  EventCreateIn,
  EventDetail,
  EventSummary,
  EventType,
  EventUpdateIn,
  TagCategory,
  TagInput,
} from '@/api/types'
import { weekdayZh } from '@/utils/format'

/** 活動可選的標籤類別（spec §7.11：tags 允許 course/skill/sport/language/interest） */
export const EVENT_TAG_CATEGORIES: TagCategory[] = ['course', 'skill', 'sport', 'language', 'interest']
export const EVENT_TITLE_MAX = 100
export const EVENT_URL_MAX = 500
export const CAPACITY_MIN = 1
export const CAPACITY_MAX = 500
export const EVENT_TAG_MAX = 10

export interface EventFormState {
  /** '' ＝公開活動（不屬於社群） */
  communityId: string
  title: string
  eventType: EventType
  description: string
  /** YYYY-MM-DD */
  startDate: string
  /** HH:mm */
  startTime: string
  endDate: string
  endTime: string
  location: string
  onlineUrl: string
  /** '' ＝不限 */
  capacity: string
  /** 報名截止（選填）：兩欄都空＝無截止 */
  rsvpDate: string
  rsvpTime: string
  coverUrl: string | null
  tags: TagInput[]
}

export type EventFormField =
  | 'title'
  | 'startDate'
  | 'startTime'
  | 'endDate'
  | 'endTime'
  | 'location'
  | 'onlineUrl'
  | 'capacity'
  | 'rsvpDate'
  | 'rsvpTime'

export type EventFormErrors = Partial<Record<EventFormField, string>>

export interface ValidateOptions {
  /** 編輯模式：目前參加人數；人數上限不可低於此值（spec §7.11 409 capacity_below_going） */
  goingCount?: number | null
}

export function emptyEventForm(communityId = ''): EventFormState {
  return {
    communityId,
    title: '',
    eventType: 'study',
    description: '',
    startDate: '',
    startTime: '',
    endDate: '',
    endTime: '',
    location: '',
    onlineUrl: '',
    capacity: '',
    rsvpDate: '',
    rsvpTime: '',
    coverUrl: null,
    tags: [],
  }
}

export function eventFormFromDetail(e: EventDetail): EventFormState {
  return {
    communityId: e.community ? String(e.community.id) : '',
    title: e.title,
    eventType: e.event_type,
    description: e.description,
    startDate: e.start_at.slice(0, 10),
    startTime: e.start_at.slice(11, 16),
    endDate: e.end_at.slice(0, 10),
    endTime: e.end_at.slice(11, 16),
    location: e.location,
    onlineUrl: e.online_url,
    capacity: e.capacity === null ? '' : String(e.capacity),
    rsvpDate: e.rsvp_deadline ? e.rsvp_deadline.slice(0, 10) : '',
    rsvpTime: e.rsvp_deadline ? e.rsvp_deadline.slice(11, 16) : '',
    coverUrl: e.cover_url,
    tags: e.tags.map((t) => ({ name: t.name, category: t.category })),
  }
}

/** `YYYY-MM-DD` + `HH:mm` → `YYYY-MM-DDTHH:mm:00`（台北當地時間、無時區，spec §3.1） */
function toDateTimeStr(date: string, time: string): string {
  return `${date}T${time}:00`
}

/**
 * 驗證表單（只做前端可判斷的規則；伺服器錯誤由 view 對應回欄位）。
 * 日期時間比較直接比字串：DateTimeStr 為固定格式，字典序即時間序。
 */
export function validateEventForm(s: EventFormState, opts: ValidateOptions = {}): EventFormErrors {
  const errors: EventFormErrors = {}

  const title = s.title.trim()
  if (!title) errors.title = '請填寫活動名稱'
  else if (title.length > EVENT_TITLE_MAX) errors.title = `活動名稱最多 ${EVENT_TITLE_MAX} 字`

  if (!s.startDate) errors.startDate = '請選擇開始日期'
  if (!s.startTime) errors.startTime = '請選擇開始時間'
  if (!s.endDate) errors.endDate = '請選擇結束日期'
  if (!s.endTime) errors.endTime = '請選擇結束時間'
  const startComplete = !errors.startDate && !errors.startTime
  if (startComplete && !errors.endDate && !errors.endTime) {
    if (toDateTimeStr(s.endDate, s.endTime) <= toDateTimeStr(s.startDate, s.startTime)) {
      errors.endTime = '結束時間必須晚於開始時間'
    }
  }

  const location = s.location.trim()
  const online = s.onlineUrl.trim()
  if (!location && !online) {
    errors.location = '地點與線上連結至少填一個'
    errors.onlineUrl = '地點與線上連結至少填一個'
  } else if (online) {
    if (online.length > EVENT_URL_MAX) errors.onlineUrl = `線上連結最多 ${EVENT_URL_MAX} 字`
    else if (!/^https?:\/\/\S+$/i.test(online)) errors.onlineUrl = '線上連結需以 http:// 或 https:// 開頭'
  }

  const cap = s.capacity.trim()
  if (cap !== '') {
    const n = Number(cap)
    if (!Number.isInteger(n) || n < CAPACITY_MIN || n > CAPACITY_MAX) {
      errors.capacity = `人數上限請填 ${CAPACITY_MIN}–${CAPACITY_MAX} 的整數，留空表示不限`
    } else if (opts.goingCount != null && n < opts.goingCount) {
      errors.capacity = `不可低於目前參加人數（${opts.goingCount} 人）`
    }
  }

  if (s.rsvpDate || s.rsvpTime) {
    if (!s.rsvpDate) errors.rsvpDate = '請選擇報名截止日期'
    else if (!s.rsvpTime) errors.rsvpTime = '請選擇報名截止時間'
    else if (startComplete && toDateTimeStr(s.rsvpDate, s.rsvpTime) > toDateTimeStr(s.startDate, s.startTime)) {
      errors.rsvpDate = '報名截止不可晚於活動開始時間'
    }
  }

  return errors
}

export function hasEventFormErrors(errors: EventFormErrors): boolean {
  return Object.keys(errors).length > 0
}

function eventFields(s: EventFormState): Omit<EventCreateIn, 'community_id'> {
  return {
    title: s.title.trim(),
    description: s.description.trim(),
    event_type: s.eventType,
    start_at: toDateTimeStr(s.startDate, s.startTime),
    end_at: toDateTimeStr(s.endDate, s.endTime),
    location: s.location.trim(),
    online_url: s.onlineUrl.trim(),
    cover_url: s.coverUrl,
    capacity: s.capacity.trim() === '' ? null : Number(s.capacity),
    rsvp_deadline: s.rsvpDate && s.rsvpTime ? toDateTimeStr(s.rsvpDate, s.rsvpTime) : null,
    tags: s.tags,
  }
}

/** 建立用請求體。所屬社群只能在建立時指定（PATCH 不含 community_id）。 */
export function toEventCreateIn(s: EventFormState): EventCreateIn {
  return {
    community_id: s.communityId ? Number(s.communityId) : null,
    ...eventFields(s),
  }
}

/** 編輯用請求體（不含 community_id）。 */
export function toEventUpdateIn(s: EventFormState): EventUpdateIn {
  return eventFields(s)
}

/** 解析路由參數或 query 中的正整數 id；無效回 null。 */
export function parseEventId(raw: unknown): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

export interface EventDayGroup {
  /** YYYY-MM-DD */
  key: string
  /** 例：12月24日 週四 */
  label: string
  events: EventSummary[]
}

export function dayLabel(key: string): string {
  const [, month, day] = key.split('-')
  return `${Number(month)}月${Number(day)}日 週${weekdayZh(key)}`
}

/** 依開始日期分組；輸入需已依 start_at 排序（API 已排序），相同日期的相鄰活動併入同一組。 */
export function groupEventsByDay(events: EventSummary[]): EventDayGroup[] {
  const groups: EventDayGroup[] = []
  for (const event of events) {
    const key = event.start_at.slice(0, 10)
    const last = groups[groups.length - 1]
    if (last && last.key === key) {
      last.events.push(event)
    } else {
      groups.push({ key, label: dayLabel(key), events: [event] })
    }
  }
  return groups
}
