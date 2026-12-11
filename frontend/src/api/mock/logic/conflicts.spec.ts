import { describe, expect, it } from 'vitest'
import type { CalendarItem } from '@/api/types'
import { findConflicts, isCommitment, overlaps } from './conflicts'

function item(over: Partial<CalendarItem> & Pick<CalendarItem, 'source' | 'id' | 'start_at' | 'end_at'>): CalendarItem {
  return {
    title: `item ${over.id}`,
    location: '',
    online_url: '',
    community: null,
    event_type: null,
    kind: null,
    rsvp_status: null,
    is_host: false,
    tags: [],
    partner: null,
    note: '',
    ...over,
  } as CalendarItem
}

const ev = (id: number, start: string, end: string, extra: Partial<CalendarItem> = {}) =>
  item({ source: 'event', id, start_at: start, end_at: end, rsvp_status: 'going', ...extra })

const en = (id: number, start: string, end: string, extra: Partial<CalendarItem> = {}) =>
  item({ source: 'entry', id, start_at: start, end_at: end, ...extra })

describe('overlaps（§11.2）', () => {
  it('完全重疊為 true', () => {
    expect(overlaps('2026-12-10T10:00:00', '2026-12-10T12:00:00', '2026-12-10T10:00:00', '2026-12-10T12:00:00')).toBe(true)
  })

  it('部分重疊（前段壓後段）為 true', () => {
    expect(overlaps('2026-12-10T10:00:00', '2026-12-10T12:00:00', '2026-12-10T11:00:00', '2026-12-10T13:00:00')).toBe(true)
  })

  it('一區間完全包住另一區間為 true', () => {
    expect(overlaps('2026-12-10T09:00:00', '2026-12-10T17:00:00', '2026-12-10T10:00:00', '2026-12-10T11:00:00')).toBe(true)
  })

  it('首尾相接（A 結束＝B 開始）不算重疊', () => {
    expect(overlaps('2026-12-10T10:00:00', '2026-12-10T12:00:00', '2026-12-10T12:00:00', '2026-12-10T14:00:00')).toBe(false)
  })

  it('首尾相接（B 結束＝A 開始）不算重疊', () => {
    expect(overlaps('2026-12-10T12:00:00', '2026-12-10T14:00:00', '2026-12-10T10:00:00', '2026-12-10T12:00:00')).toBe(false)
  })

  it('完全分開為 false', () => {
    expect(overlaps('2026-12-10T10:00:00', '2026-12-10T11:00:00', '2026-12-10T15:00:00', '2026-12-10T16:00:00')).toBe(false)
  })

  it('跨日：前一天 23:00 到隔天 01:00 與隔天 00:30 重疊', () => {
    expect(overlaps('2026-12-10T23:00:00', '2026-12-11T01:00:00', '2026-12-11T00:30:00', '2026-12-11T02:00:00')).toBe(true)
  })

  it('跨日首尾相接（隔天 00:00 整）不算重疊', () => {
    expect(overlaps('2026-12-10T22:00:00', '2026-12-11T00:00:00', '2026-12-11T00:00:00', '2026-12-11T02:00:00')).toBe(false)
  })

  it('跨月與跨年仍以字串順序正確比較', () => {
    expect(overlaps('2026-12-31T23:00:00', '2027-01-01T01:00:00', '2027-01-01T00:00:00', '2027-01-01T02:00:00')).toBe(true)
    expect(overlaps('2026-12-31T23:00:00', '2027-01-01T00:00:00', '2027-01-01T00:00:00', '2027-01-01T02:00:00')).toBe(false)
  })
})

describe('isCommitment（§11.1）', () => {
  it('entry 一律是行程（即使 is_host=false、rsvp_status=null）', () => {
    expect(isCommitment(en(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00'))).toBe(true)
  })

  it('event：RSVP 為 going 是行程', () => {
    expect(isCommitment(ev(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00', { rsvp_status: 'going' }))).toBe(true)
  })

  it('event：我是主辦人是行程（即使 rsvp_status 為 null）', () => {
    expect(isCommitment(ev(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00', { rsvp_status: null, is_host: true }))).toBe(true)
  })

  it('event：maybe 不是行程', () => {
    expect(isCommitment(ev(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00', { rsvp_status: 'maybe' }))).toBe(false)
  })

  it('event：not_going 或 null 且非主辦人不是行程', () => {
    expect(isCommitment(ev(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00', { rsvp_status: 'not_going' }))).toBe(false)
    expect(isCommitment(ev(1, '2026-12-10T10:00:00', '2026-12-10T11:00:00', { rsvp_status: null }))).toBe(false)
  })
})

describe('findConflicts（§11.1–11.3）', () => {
  const START = '2026-12-10T10:00:00'
  const END = '2026-12-10T12:00:00'

  it('沒有任何項目時回傳空陣列', () => {
    expect(findConflicts([], START, END)).toEqual([])
  })

  it('重疊的 going 活動與自訂行程都會被找出', () => {
    const items = [ev(1, '2026-12-10T11:00:00', '2026-12-10T13:00:00'), en(2, '2026-12-10T09:00:00', '2026-12-10T10:30:00')]
    expect(findConflicts(items, START, END).map((i) => `${i.source}:${i.id}`)).toEqual(['entry:2', 'event:1'])
  })

  it('首尾相接的項目不算衝突', () => {
    const items = [en(1, '2026-12-10T08:00:00', '2026-12-10T10:00:00'), en(2, '2026-12-10T12:00:00', '2026-12-10T13:00:00')]
    expect(findConflicts(items, START, END)).toEqual([])
  })

  it('maybe 活動不算衝突，即使時間重疊', () => {
    const items = [ev(1, '2026-12-10T10:30:00', '2026-12-10T11:30:00', { rsvp_status: 'maybe' })]
    expect(findConflicts(items, START, END)).toEqual([])
  })

  it('主辦人的活動（即使 rsvp_status 非 going）算衝突', () => {
    const items = [ev(1, '2026-12-10T10:30:00', '2026-12-10T11:30:00', { rsvp_status: null, is_host: true })]
    expect(findConflicts(items, START, END).map((i) => i.id)).toEqual([1])
  })

  it('not_going 活動不算衝突', () => {
    const items = [ev(1, '2026-12-10T10:30:00', '2026-12-10T11:30:00', { rsvp_status: 'not_going' })]
    expect(findConflicts(items, START, END)).toEqual([])
  })

  it('exclude.event_id 排除同一個活動（報名此活動時不與自己衝突）', () => {
    const items = [ev(7, '2026-12-10T10:00:00', '2026-12-10T12:00:00')]
    expect(findConflicts(items, START, END, { event_id: 7 })).toEqual([])
  })

  it('exclude.event_id 不會誤排除 id 相同的自訂行程', () => {
    const items = [en(7, '2026-12-10T10:00:00', '2026-12-10T12:00:00')]
    expect(findConflicts(items, START, END, { event_id: 7 }).map((i) => `${i.source}:${i.id}`)).toEqual(['entry:7'])
  })

  it('exclude.entry_id 排除同一筆自訂行程（修改行程時不與自己衝突）', () => {
    const items = [en(3, '2026-12-10T10:00:00', '2026-12-10T12:00:00'), en(4, '2026-12-10T10:00:00', '2026-12-10T12:00:00')]
    expect(findConflicts(items, START, END, { entry_id: 3 }).map((i) => i.id)).toEqual([4])
  })

  it('exclude.entry_id 不會誤排除 id 相同的活動', () => {
    const items = [ev(3, '2026-12-10T10:00:00', '2026-12-10T12:00:00')]
    expect(findConflicts(items, START, END, { entry_id: 3 }).map((i) => `${i.source}:${i.id}`)).toEqual(['event:3'])
  })

  it('跨日的項目若與查詢區間重疊會被找出', () => {
    const items = [en(1, '2026-12-09T22:00:00', '2026-12-10T10:30:00')]
    expect(findConflicts(items, START, END).map((i) => i.id)).toEqual([1])
  })

  it('結果依 start_at 舊→新排序，且不修改傳入陣列', () => {
    const items = [
      en(1, '2026-12-10T11:00:00', '2026-12-10T11:30:00'),
      en(2, '2026-12-10T10:15:00', '2026-12-10T10:45:00'),
      en(3, '2026-12-10T10:00:00', '2026-12-10T10:05:00'),
    ]
    const snapshot = items.map((i) => i.id)
    expect(findConflicts(items, START, END).map((i) => i.id)).toEqual([3, 2, 1])
    expect(items.map((i) => i.id)).toEqual(snapshot)
  })
})
