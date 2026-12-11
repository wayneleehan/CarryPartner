import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import EventPanel from './EventPanel.vue'
import { cancelEvent, getEvent, rsvpEvent } from '@/api/events'
import { checkConflicts } from '@/api/calendar'
import type { CalendarItem, EventDetail } from '@/api/types'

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

const getEventMock = vi.mocked(getEvent)
const rsvpEventMock = vi.mocked(rsvpEvent)
const cancelEventMock = vi.mocked(cancelEvent)
const checkConflictsMock = vi.mocked(checkConflicts)

function makeDetail(overrides: Partial<EventDetail> = {}): EventDetail {
  return {
    id: 5,
    title: '英文口說練習',
    event_type: 'language',
    start_at: '2026-12-12T19:00:00',
    end_at: '2026-12-12T21:00:00',
    location: '學生活動中心',
    online_url: '',
    cover_url: null,
    capacity: 4,
    going_count: 4,
    remaining: 0,
    is_full: true,
    rsvp_deadline: null,
    rsvp_open: true,
    status: 'active',
    host: { id: 9, username: 'host', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
    community: null,
    tags: [],
    going_preview: [],
    my_rsvp: null,
    description: '一起練口說',
    can_edit: false,
    attendees_going: [],
    attendees_maybe: [],
    ...overrides,
  } as EventDetail
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/events/:id/edit', component: { render: () => null } },
      { path: '/communities/:id', component: { render: () => null } },
    ],
  })
}

/** Modal 使用 Teleport 到 body，因此用 document 查找按鈕 */
function bodyButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((b) =>
    b.textContent?.includes(text),
  ) as HTMLButtonElement | undefined
}

function rsvpButton(w: VueWrapper, label: string) {
  const btn = w.findAll('button').find((b) => b.text() === label)
  if (!btn) throw new Error(`找不到按鈕 ${label}`)
  return btn
}

async function mountPanel(detail: EventDetail) {
  getEventMock.mockResolvedValue(detail)
  const router = makeRouter()
  await router.push('/')
  await router.isReady()
  const w = mount(EventPanel, {
    props: { eventId: detail.id },
    attachTo: document.body,
    global: { plugins: [router] },
  })
  await flushPromises()
  return w
}

describe('EventPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    checkConflictsMock.mockResolvedValue([])
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('full event: shows 已額滿, disables 參加 but keeps 不確定 enabled', async () => {
    const w = await mountPanel(makeDetail({ is_full: true, my_rsvp: null }))
    expect(w.text()).toContain('已額滿')
    expect(rsvpButton(w, '參加').attributes('disabled')).toBeDefined()
    expect(rsvpButton(w, '不確定').attributes('disabled')).toBeUndefined()
    expect(rsvpButton(w, '不參加').attributes('disabled')).toBeUndefined()
    expect(w.text()).not.toContain('候補')
    w.unmount()
  })

  it('online_url 是 https → 顯示可點的線上連結', async () => {
    const w = await mountPanel(makeDetail({ online_url: 'https://meet.example.test/x' }))
    const link = w.find('a.ep-link')
    expect(link.exists()).toBe(true)
    expect(link.attributes('href')).toBe('https://meet.example.test/x')
    w.unmount()
  })

  it.each(['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'meet.example.test/x'])(
    'online_url 不是 http(s)（%s）→ 不渲染成連結',
    async (url) => {
      const w = await mountPanel(makeDetail({ online_url: url }))
      expect(w.find('a.ep-link').exists()).toBe(false)
      expect(w.html()).not.toContain(`href="${url}"`)
      w.unmount()
    },
  )

  it('closed registration: shows 報名已截止 and disables every RSVP button', async () => {
    const w = await mountPanel(makeDetail({ is_full: false, rsvp_open: false, remaining: 0 }))
    expect(w.text()).toContain('報名已截止')
    for (const label of ['參加', '不確定', '不參加']) {
      expect(rsvpButton(w, label).attributes('disabled')).toBeDefined()
    }
    w.unmount()
  })

  it('conflict: ConfirmDialog opens and 再想想 does not call rsvpEvent', async () => {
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
    checkConflictsMock.mockResolvedValue([conflict])
    const w = await mountPanel(makeDetail({ is_full: false, remaining: 2, going_count: 2 }))

    await rsvpButton(w, '參加').trigger('click')
    await flushPromises()

    expect(checkConflictsMock).toHaveBeenCalledWith(
      expect.objectContaining({ exclude_event_id: 5 }),
    )
    expect(document.body.textContent).toContain('行程時間重疊')
    expect(document.body.textContent).toContain('家教時間')

    const cancelBtn = bodyButton('再想想')
    expect(cancelBtn).toBeDefined()
    cancelBtn!.click()
    await flushPromises()

    expect(rsvpEventMock).not.toHaveBeenCalled()
    expect(bodyButton('再想想')).toBeUndefined() // 對話框已關閉
    expect(w.emitted('changed')).toBeUndefined()
    expect(w.text()).not.toContain('這個活動與你的其他行程時間重疊')
    w.unmount()
  })

  it('without conflicts: rsvpEvent is called and changed is emitted', async () => {
    const updated = makeDetail({ is_full: false, my_rsvp: 'maybe' })
    rsvpEventMock.mockResolvedValue({ event: updated, conflicts: [] })
    const w = await mountPanel(makeDetail({ is_full: false, remaining: 2, going_count: 2 }))

    await rsvpButton(w, '不確定').trigger('click')
    await flushPromises()

    expect(rsvpEventMock).toHaveBeenCalledWith(5, { status: 'maybe' })
    expect(w.emitted('changed')?.[0]?.[0]).toEqual(updated)
    w.unmount()
  })

  it('owner can cancel the event through ConfirmDialog', async () => {
    cancelEventMock.mockResolvedValue(makeDetail({ status: 'cancelled' }))
    const w = await mountPanel(makeDetail({ can_edit: true, is_full: false, remaining: 2 }))

    await w.findAll('button').find((b) => b.text() === '取消活動')!.trigger('click')
    await flushPromises()
    bodyButton('確認取消')?.click()
    await flushPromises()

    expect(cancelEventMock).toHaveBeenCalledWith(5)
    expect(w.text()).toContain('活動已取消')
    w.unmount()
  })
})
