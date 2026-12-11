import type { DateTimeStr, RsvpStatus } from '@/api/types'

/**
 * 活動衍生欄位與 RSVP 規則（spec §7.11）。純函式，不碰 db。
 */

export interface EventDerivedInput {
  capacity: number | null
  going_count: number
  status: string
  start_at: DateTimeStr
  rsvp_deadline: DateTimeStr | null
}

export interface EventDerived {
  remaining: number | null
  is_full: boolean
  rsvp_open: boolean
}

export interface RsvpErrorInfo {
  status: number
  code: string
  detail: string
}

/**
 * §7.11：
 * - remaining＝capacity − going_count（capacity null 時 null）
 * - is_full＝capacity 非 null 且 going_count ≥ capacity
 * - rsvp_open＝status=active 且 now < start_at 且（rsvp_deadline 為 null 或 now ≤ rsvp_deadline）
 */
export function eventDerived(e: EventDerivedInput, now: DateTimeStr): EventDerived {
  const remaining = e.capacity === null ? null : e.capacity - e.going_count
  const is_full = e.capacity !== null && e.going_count >= e.capacity
  const rsvp_open =
    e.status === 'active' &&
    now < e.start_at &&
    (e.rsvp_deadline === null || now <= e.rsvp_deadline)
  return { remaining, is_full, rsvp_open }
}

/**
 * RSVP 錯誤判定。回傳 null 表示允許；否則回傳要拋出的 status／code／detail。
 * newStatus 為 null 代表取消報名（DELETE）。
 * 檢查順序：rsvp_closed → event_full → host_must_attend。
 * - rsvp_closed：rsvp_open 為 false
 * - event_full：新狀態為 going、活動已額滿、且我目前不是 going（maybe 不受上限限制）
 * - host_must_attend：我是主辦人，且新狀態不是 going（含取消）
 */
export function rsvpError(args: {
  derived: EventDerived
  currentStatus: RsvpStatus | null
  newStatus: RsvpStatus | null
  isHost: boolean
}): RsvpErrorInfo | null {
  const { derived, currentStatus, newStatus, isHost } = args
  if (!derived.rsvp_open) {
    return { status: 409, code: 'rsvp_closed', detail: '報名已截止' }
  }
  if (newStatus === 'going' && derived.is_full && currentStatus !== 'going') {
    return { status: 409, code: 'event_full', detail: '活動已額滿' }
  }
  if (isHost && newStatus !== 'going') {
    return { status: 400, code: 'host_must_attend', detail: '主辦人必須參加活動' }
  }
  return null
}
