import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import EventsView from './EventsView.vue'
import EventPanel from '@/components/domain/EventPanel.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import { getEvent, listEvents } from '@/api/events'
import { getCalendar } from '@/api/calendar'
import type { EventDetail, EventSummary, Page } from '@/api/types'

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

const listEventsMock = vi.mocked(listEvents)
const getEventMock = vi.mocked(getEvent)

const host = { id: 1, username: 'h', nickname: '主辦', avatar_url: null, school: '', department: '', grade: '' } as const

function makeSummary(id: number): EventSummary {
  return {
    id,
    title: `活動 ${id}`,
    event_type: 'study',
    start_at: '2026-12-24T19:00:00',
    end_at: '2026-12-24T21:00:00',
    location: '圖書館',
    online_url: '',
    cover_url: null,
    capacity: null,
    going_count: 0,
    remaining: null,
    is_full: false,
    rsvp_deadline: null,
    rsvp_open: true,
    status: 'active',
    host,
    community: null,
    tags: [],
    going_preview: [],
    my_rsvp: null,
  }
}

function makeDetail(id: number): EventDetail {
  return {
    ...makeSummary(id),
    description: '',
    attendees_going: [],
    attendees_maybe: [],
    can_edit: false,
  }
}

function page(items: EventSummary[]): Page<EventSummary> {
  return { items, total: items.length, page: 1, page_size: 20 }
}

// 測試用路由：只需要 /events 能被 router.replace，其餘路徑讓 RouterLink 有目標
const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/events', name: 'events', component: EventsView },
    { path: '/events/new', name: 'event-new', component: { render: () => null } },
    { path: '/events/:id', name: 'event-detail', component: { render: () => null } },
    { path: '/communities/:id', name: 'community', component: { render: () => null } },
  ],
})

async function mountAt(url: string) {
  await router.push(url)
  await router.isReady()
  const wrapper = mount(EventsView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('EventsView ?event= side-peek', () => {
  beforeEach(async () => {
    listEventsMock.mockReset()
    getEventMock.mockReset()
    listEventsMock.mockResolvedValue(page([makeSummary(5), makeSummary(6)]))
    getEventMock.mockImplementation(async (id: number) => makeDetail(id))
    vi.mocked(getCalendar).mockResolvedValue([])
    await router.push('/events')
  })

  it('opens the side-peek on a direct ?event= load', async () => {
    const w = await mountAt('/events?event=5')
    expect(w.findComponent(SidePeek).props('open')).toBe(true)
    expect(w.findComponent(EventPanel).props('eventId')).toBe(5)
  })

  it('clicking a row writes ?event= and closing removes it', async () => {
    const w = await mountAt('/events')
    expect(w.findComponent(SidePeek).props('open')).toBe(false)

    await w.findAll('.event-row')[1].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.event).toBe('6')
    expect(w.findComponent(SidePeek).props('open')).toBe(true)
    expect(w.findComponent(EventPanel).props('eventId')).toBe(6)

    w.findComponent(SidePeek).vm.$emit('close')
    await flushPromises()
    expect(router.currentRoute.value.query.event).toBeUndefined()
    expect(w.findComponent(SidePeek).props('open')).toBe(false)
  })
})
