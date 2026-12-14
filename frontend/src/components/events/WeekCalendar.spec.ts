import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import dayjs from 'dayjs'
import WeekCalendar from './WeekCalendar.vue'
import { getCalendar } from '@/api/calendar'
import type { CalendarItem } from '@/api/types'

vi.mock('@/api/calendar', () => ({ getCalendar: vi.fn() }))

function item(id: number, isHost: boolean, source: 'event' | 'entry' = 'event'): CalendarItem {
  const d = dayjs().format('YYYY-MM-DD')
  return {
    source,
    id,
    title: `活動 ${id}`,
    start_at: `${d}T10:00:00`,
    end_at: `${d}T12:00:00`,
    location: '',
    online_url: '',
    community: null,
    event_type: 'study',
    kind: null,
    rsvp_status: isHost ? null : 'going',
    is_host: isHost,
    tags: [],
    partner: null,
    note: '',
  } as CalendarItem
}

describe('WeekCalendar', () => {
  it('shows only events, colored by host vs others, and emits open', async () => {
    vi.mocked(getCalendar).mockResolvedValue([item(1, true), item(2, false), item(3, false, 'entry')])
    const w = mount(WeekCalendar)
    await flushPromises()

    const evs = w.findAll('.week__ev')
    expect(evs).toHaveLength(2)
    expect(evs[0].classes()).toContain('is-host')
    expect(evs[1].classes()).toContain('is-guest')
    expect(w.find('.week__day.is-today .week__ev').exists()).toBe(true)

    await evs[1].trigger('click')
    expect(w.emitted('open')?.[0]).toEqual([2])
  })

  it('loads the next week when the arrow is pressed', async () => {
    vi.mocked(getCalendar).mockClear().mockResolvedValue([])
    const w = mount(WeekCalendar)
    await flushPromises()
    await w.find('[aria-label="下一週"]').trigger('click')
    await flushPromises()
    const [first, second] = vi.mocked(getCalendar).mock.calls.map((c) => c[0].start)
    expect(dayjs(second).diff(dayjs(first), 'day')).toBe(7)
    expect(w.find('.week__today').exists()).toBe(true)
  })
})
