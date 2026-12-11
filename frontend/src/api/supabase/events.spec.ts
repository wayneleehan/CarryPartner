import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CalendarItem, EventDetail } from '../types'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))
import { callRpc } from './rpc'
import { eventsSupabase } from './events'

const rpc = vi.mocked(callRpc)

const detail = (id: number, start_at: string, end_at: string) => ({ id, start_at, end_at }) as EventDetail
const cal = (source: 'event' | 'entry', id: number, start_at: string, end_at: string, rsvp_status: CalendarItem['rsvp_status'] = null) =>
  ({ source, id, start_at, end_at, rsvp_status, is_host: false }) as CalendarItem

beforeEach(() => rpc.mockReset())

describe('eventsSupabase rpc mapping', () => {
  it('maps list/get/create/update/cancel/cancelRsvp to api_* with p_ names', async () => {
    rpc.mockResolvedValue(null)
    await eventsSupabase.listEvents({ scope: 'past', page: 2 })
    expect(rpc).toHaveBeenLastCalledWith('api_list_events', { p_query: { scope: 'past', page: 2 } })
    await eventsSupabase.getEvent(4)
    expect(rpc).toHaveBeenLastCalledWith('api_get_event', { p_id: 4 })
    const b = { title: 'x', description: '', event_type: 'study' as const, start_at: 'a', end_at: 'b', tags: [] }
    await eventsSupabase.createEvent(b)
    expect(rpc).toHaveBeenLastCalledWith('api_create_event', { p_body: b })
    await eventsSupabase.updateEvent(4, { title: 'y' })
    expect(rpc).toHaveBeenLastCalledWith('api_update_event', { p_id: 4, p_body: { title: 'y' } })
    await eventsSupabase.cancelEvent(4)
    expect(rpc).toHaveBeenLastCalledWith('api_cancel_event', { p_id: 4 })
    await expect(eventsSupabase.cancelRsvp(4)).resolves.toBeUndefined()
    expect(rpc).toHaveBeenLastCalledWith('api_cancel_rsvp', { p_id: 4 })
  })
})

describe('eventsSupabase.rsvpEvent', () => {
  const E = detail(10, '2026-12-05T10:00:00', '2026-12-05T12:00:00')

  it('going: conflicts come from the window over the event interval, excluding the event itself and maybes', async () => {
    rpc.mockResolvedValueOnce(E).mockResolvedValueOnce([
      cal('event', 10, E.start_at, E.end_at, 'going'), // itself
      cal('event', 11, '2026-12-05T11:00:00', '2026-12-05T13:00:00', 'going'), // conflict
      cal('event', 12, '2026-12-05T10:30:00', '2026-12-05T11:30:00', 'maybe'), // maybe: ignored
      cal('entry', 10, '2026-12-05T09:00:00', '2026-12-05T10:30:00'), // same id but entry: conflict
      cal('event', 13, '2026-12-05T12:00:00', '2026-12-05T13:00:00', 'going'), // touching: ignored
    ])
    const out = await eventsSupabase.rsvpEvent(10, { status: 'going' })
    expect(rpc).toHaveBeenNthCalledWith(1, 'api_rsvp_event', { p_id: 10, p_body: { status: 'going' } })
    expect(rpc).toHaveBeenNthCalledWith(2, 'api_calendar_window', { p_start: E.start_at, p_end: E.end_at })
    expect(out.event).toEqual(E)
    expect(out.conflicts.map((i) => `${i.source}:${i.id}`)).toEqual(['entry:10', 'event:11'])
  })

  it('maybe also computes conflicts', async () => {
    rpc.mockResolvedValueOnce(E).mockResolvedValueOnce([cal('entry', 1, '2026-12-05T10:00:00', '2026-12-05T11:00:00')])
    const out = await eventsSupabase.rsvpEvent(10, { status: 'maybe' })
    expect(out.conflicts).toHaveLength(1)
  })

  it('not_going: conflicts is [] and the window is not fetched', async () => {
    rpc.mockResolvedValueOnce(E)
    const out = await eventsSupabase.rsvpEvent(10, { status: 'not_going' })
    expect(out.conflicts).toEqual([])
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('propagates rsvp errors without fetching the window', async () => {
    rpc.mockRejectedValueOnce(Object.assign(new Error('x'), { status: 409, code: 'event_full' }))
    await expect(eventsSupabase.rsvpEvent(10, { status: 'going' })).rejects.toMatchObject({ code: 'event_full' })
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
