import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarItem } from '../types'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))
import { callRpc } from './rpc'
import { calendarSupabase } from './calendar'

const rpc = vi.mocked(callRpc)

function item(over: Partial<CalendarItem> & Pick<CalendarItem, 'source' | 'id' | 'start_at' | 'end_at'>): CalendarItem {
  return {
    title: 't',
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
  }
}

const ev = (id: number, start_at: string, end_at: string, over: Partial<CalendarItem> = {}) =>
  item({ source: 'event', id, start_at, end_at, rsvp_status: 'going', ...over })
const en = (id: number, start_at: string, end_at: string) => item({ source: 'entry', id, start_at, end_at })

beforeEach(() => rpc.mockReset())

describe('getCalendar', () => {
  it('calls api_calendar_window with day boundaries', async () => {
    rpc.mockResolvedValueOnce([])
    await calendarSupabase.getCalendar({ start: '2026-12-01', end: '2026-12-14' })
    expect(rpc).toHaveBeenCalledWith('api_calendar_window', {
      p_start: '2026-12-01T00:00:00',
      p_end: '2026-12-14T23:59:59',
    })
  })

  it('accepts exactly 62 days inclusive', async () => {
    rpc.mockResolvedValueOnce([])
    await expect(calendarSupabase.getCalendar({ start: '2026-01-01', end: '2026-03-03' })).resolves.toEqual([])
  })

  it('rejects 63 days with 422 invalid_range and never calls the rpc', async () => {
    await expect(calendarSupabase.getCalendar({ start: '2026-01-01', end: '2026-03-04' })).rejects.toMatchObject({
      status: 422,
      code: 'invalid_range',
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('rejects end before start and malformed dates', async () => {
    await expect(calendarSupabase.getCalendar({ start: '2026-02-02', end: '2026-02-01' })).rejects.toMatchObject({ code: 'invalid_range' })
    await expect(calendarSupabase.getCalendar({ start: 'nope', end: '2026-02-01' })).rejects.toMatchObject({ code: 'invalid_range' })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('checkConflicts', () => {
  it('rejects end <= start with 422 invalid_time_range', async () => {
    await expect(
      calendarSupabase.checkConflicts({ start_at: '2026-12-01T10:00:00', end_at: '2026-12-01T10:00:00' }),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_time_range' })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('fetches window(start_at,end_at) and keeps only overlapping commitments, oldest first', async () => {
    rpc.mockResolvedValueOnce([
      ev(1, '2026-12-01T09:00:00', '2026-12-01T10:30:00'), // overlaps
      ev(2, '2026-12-01T10:00:00', '2026-12-01T11:00:00', { rsvp_status: 'maybe' }), // maybe: not a commitment
      ev(3, '2026-12-01T08:00:00', '2026-12-01T09:00:00'), // touches start: no conflict
      en(4, '2026-12-01T10:15:00', '2026-12-01T10:45:00'), // overlaps
    ])
    const out = await calendarSupabase.checkConflicts({ start_at: '2026-12-01T09:00:00', end_at: '2026-12-01T11:00:00' })
    expect(rpc).toHaveBeenCalledWith('api_calendar_window', { p_start: '2026-12-01T09:00:00', p_end: '2026-12-01T11:00:00' })
    expect(out.map((i) => `${i.source}:${i.id}`)).toEqual(['event:1', 'entry:4'])
  })

  it('excludes by source: exclude_event_id never removes an entry with the same id', async () => {
    rpc.mockResolvedValueOnce([ev(5, '2026-12-01T09:00:00', '2026-12-01T10:00:00'), en(5, '2026-12-01T09:00:00', '2026-12-01T10:00:00')])
    const out = await calendarSupabase.checkConflicts({
      start_at: '2026-12-01T09:00:00',
      end_at: '2026-12-01T10:00:00',
      exclude_event_id: 5,
    })
    expect(out.map((i) => `${i.source}:${i.id}`)).toEqual(['entry:5'])
  })

  it('exclude_entry_id removes only the entry', async () => {
    rpc.mockResolvedValueOnce([ev(5, '2026-12-01T09:00:00', '2026-12-01T10:00:00'), en(5, '2026-12-01T09:00:00', '2026-12-01T10:00:00')])
    const out = await calendarSupabase.checkConflicts({
      start_at: '2026-12-01T09:00:00',
      end_at: '2026-12-01T10:00:00',
      exclude_entry_id: 5,
    })
    expect(out.map((i) => `${i.source}:${i.id}`)).toEqual(['event:5'])
  })
})

describe('calendar entries', () => {
  const body = { title: 'x', kind: 'study' as const, start_at: '2026-12-01T09:00:00', end_at: '2026-12-01T10:00:00' }

  it('createCalendarEntry: calls the rpc, then builds conflicts excluding the entry itself', async () => {
    const created = en(7, body.start_at, body.end_at)
    rpc.mockResolvedValueOnce(created).mockResolvedValueOnce([created, ev(1, '2026-12-01T09:30:00', '2026-12-01T11:00:00')])
    const out = await calendarSupabase.createCalendarEntry(body)
    expect(rpc).toHaveBeenNthCalledWith(1, 'api_create_calendar_entry', { p_body: body })
    expect(rpc).toHaveBeenNthCalledWith(2, 'api_calendar_window', { p_start: body.start_at, p_end: body.end_at })
    expect(out.entry).toEqual(created)
    expect(out.conflicts.map((i) => `${i.source}:${i.id}`)).toEqual(['event:1'])
  })

  it('updateCalendarEntry: passes id and body, excludes the entry itself', async () => {
    const updated = en(7, '2026-12-02T09:00:00', '2026-12-02T10:00:00')
    rpc.mockResolvedValueOnce(updated).mockResolvedValueOnce([updated])
    const out = await calendarSupabase.updateCalendarEntry(7, { start_at: updated.start_at })
    expect(rpc).toHaveBeenNthCalledWith(1, 'api_update_calendar_entry', { p_id: 7, p_body: { start_at: updated.start_at } })
    expect(out.conflicts).toEqual([])
  })

  it('a failing create does not fetch the window', async () => {
    rpc.mockRejectedValueOnce(new Error('boom'))
    await expect(calendarSupabase.createCalendarEntry(body)).rejects.toThrow('boom')
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('deleteCalendarEntry resolves to undefined', async () => {
    rpc.mockResolvedValueOnce(null)
    await expect(calendarSupabase.deleteCalendarEntry(3)).resolves.toBeUndefined()
    expect(rpc).toHaveBeenCalledWith('api_delete_calendar_entry', { p_id: 3 })
  })
})

describe('exchanges and counters', () => {
  it('maps to the matching rpcs', async () => {
    rpc.mockResolvedValue([])
    await calendarSupabase.listExchanges()
    expect(rpc).toHaveBeenLastCalledWith('api_list_exchanges')
    const b = { title: 'x', happened_at: '2026-12-01T09:00:00' }
    rpc.mockResolvedValueOnce({ id: 1 })
    await calendarSupabase.createExchange(b)
    expect(rpc).toHaveBeenLastCalledWith('api_create_exchange', { p_body: b })
    rpc.mockResolvedValueOnce(null)
    await expect(calendarSupabase.deleteExchange(9)).resolves.toBeUndefined()
    expect(rpc).toHaveBeenLastCalledWith('api_delete_exchange', { p_id: 9 })
    rpc.mockResolvedValueOnce({ unread_messages: 1, pending_invitations: 0, pending_community_invites: 0, pending_join_requests: 0 })
    await expect(calendarSupabase.getCounters()).resolves.toMatchObject({ unread_messages: 1 })
    expect(rpc).toHaveBeenLastCalledWith('api_get_counters')
  })
})
