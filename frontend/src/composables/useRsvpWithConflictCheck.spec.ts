import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { useRsvpWithConflictCheck } from './useRsvpWithConflictCheck'
import { rsvpEvent } from '@/api/events'
import { checkConflicts } from '@/api/calendar'
import type { CalendarItem, EventSummary } from '@/api/types'

vi.mock('@/api/events', () => ({
  listEvents: vi.fn(),
  getEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  cancelEvent: vi.fn(),
  rsvpEvent: vi.fn(),
  cancelRsvp: vi.fn(),
}))

vi.mock('@/api/calendar', () => ({
  getCalendar: vi.fn(),
  checkConflicts: vi.fn(),
  createCalendarEntry: vi.fn(),
  updateCalendarEntry: vi.fn(),
  deleteCalendarEntry: vi.fn(),
  listExchanges: vi.fn(),
  createExchange: vi.fn(),
  deleteExchange: vi.fn(),
  getCounters: vi.fn(),
}))

const rsvpEventMock = vi.mocked(rsvpEvent)
const checkConflictsMock = vi.mocked(checkConflicts)

const event: EventSummary = {
  id: 7,
  title: '讀書會',
  event_type: 'study',
  start_at: '2026-12-12T19:00:00',
  end_at: '2026-12-12T21:00:00',
  location: '圖書館',
  online_url: '',
  cover_url: null,
  capacity: null,
  going_count: 1,
  remaining: null,
  is_full: false,
  rsvp_deadline: null,
  rsvp_open: true,
  status: 'active',
  host: { id: 1, username: 'h', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
  community: null,
  tags: [],
  going_preview: [],
  my_rsvp: null,
}

const conflict: CalendarItem = {
  source: 'entry',
  id: 3,
  title: '家教時間',
  start_at: '2026-12-12T20:00:00',
  end_at: '2026-12-12T22:00:00',
  location: '',
  online_url: '',
  community: null,
  event_type: null,
  kind: 'other',
  rsvp_status: null,
  is_host: false,
  tags: [],
  partner: null,
  note: '',
}

describe('useRsvpWithConflictCheck.rsvp', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('resolves null and does not call rsvpEvent when the user cancels the conflict dialog', async () => {
    checkConflictsMock.mockResolvedValue([conflict])
    const { rsvp, dialogProps, cancelConflict } = useRsvpWithConflictCheck()

    expect(dialogProps.value.cancelText).toBe('再想想')
    const pending = rsvp(event, 'going')
    await flushPromises()
    expect(dialogProps.value.open).toBe(true)

    cancelConflict()
    await expect(pending).resolves.toBeNull()
    expect(rsvpEventMock).not.toHaveBeenCalled()
    expect(dialogProps.value.open).toBe(false)
  })

  it('calls rsvpEvent and resolves with the output after confirming the conflict', async () => {
    checkConflictsMock.mockResolvedValue([conflict])
    const out = { event: { ...event, my_rsvp: 'going' }, conflicts: [conflict] }
    rsvpEventMock.mockResolvedValue(out as never)
    const { rsvp, confirmConflict } = useRsvpWithConflictCheck()

    const pending = rsvp(event, 'going')
    await flushPromises()
    confirmConflict()

    await expect(pending).resolves.toEqual(out)
    expect(rsvpEventMock).toHaveBeenCalledWith(7, { status: 'going' })
  })

  it('does not check conflicts for not_going', async () => {
    rsvpEventMock.mockResolvedValue({ event, conflicts: [] } as never)
    const { rsvp } = useRsvpWithConflictCheck()
    await rsvp(event, 'not_going')
    expect(checkConflictsMock).not.toHaveBeenCalled()
  })
})
