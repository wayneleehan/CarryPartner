import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import CalendarView from './CalendarView.vue'
import { createCalendarEntry, getCalendar } from '@/api/calendar'
import type { CalendarItem } from '@/api/types'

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

vi.mock('@/api/invitations', () => ({
  listConnections: vi.fn().mockResolvedValue([]),
}))

vi.mock('@/api/events', () => ({
  listEvents: vi.fn(),
  getEvent: vi.fn(),
  createEvent: vi.fn(),
  updateEvent: vi.fn(),
  cancelEvent: vi.fn(),
  rsvpEvent: vi.fn(),
  cancelRsvp: vi.fn(),
}))

const getCalendarMock = vi.mocked(getCalendar)
const createMock = vi.mocked(createCalendarEntry)

let wrapper: VueWrapper | undefined
const originalMatchMedia = window.matchMedia

function item(overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    source: 'entry',
    id: 1,
    title: '初會第三章習題',
    start_at: '2026-12-10T14:00:00',
    end_at: '2026-12-10T16:00:00',
    location: '',
    online_url: '',
    community: null,
    event_type: null,
    kind: 'study',
    rsvp_status: null,
    is_host: false,
    tags: [],
    partner: null,
    note: '',
    ...overrides,
  }
}

function setNarrow(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes('max-width: 1023px'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

function mountView(): VueWrapper {
    wrapper = mount(CalendarView, { attachTo: document.body, global: { stubs: { RouterLink: true } } })
  return wrapper
}

function buttonByText(text: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T10:00:00'))
  vi.clearAllMocks()
  getCalendarMock.mockResolvedValue([])
  setNarrow(false)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  window.matchMedia = originalMatchMedia
  vi.useRealTimers()
})

describe('CalendarView', () => {
  it('loads the visible six-week range on mount (Monday-first matrix)', async () => {
    mountView()
    await flushPromises()
    expect(getCalendarMock).toHaveBeenCalledWith({ start: '2026-11-30', end: '2027-01-10' })
    expect(document.querySelector('.cal__title')?.textContent).toBe('2026 年 12 月')
  })

  it('shows a month grid on desktop and only the agenda below 1024px', async () => {
    getCalendarMock.mockResolvedValue([item()])
    mountView()
    await flushPromises()
    expect(document.querySelector('.month-grid')).not.toBeNull()
    wrapper?.unmount()

    setNarrow(true)
    mountView()
    await flushPromises()
    expect(document.querySelector('.month-grid')).toBeNull()
    expect(document.querySelector('.agenda')?.textContent).toContain('初會第三章習題')
    // 窄螢幕沒有月曆／議程切換
    expect(document.querySelector('[role="tablist"]')).toBeNull()
  })

  it('switches to the agenda view from the tabs', async () => {
    mountView()
    await flushPromises()
    const agendaTab = [...document.querySelectorAll<HTMLElement>('[role="tab"], button')].find(
      (el) => el.textContent?.trim() === '議程',
    )
    agendaTab?.click()
    await flushPromises()
    expect(document.querySelector('.month-grid')).toBeNull()
    expect(document.querySelector('.agenda')).toBeNull()
    expect(document.body.textContent).toContain('這個月還沒有行程')
  })

  it('shows the error state with a retry button when loading fails', async () => {
    getCalendarMock.mockRejectedValueOnce(new Error('boom'))
    mountView()
    await flushPromises()
    expect(document.body.textContent).toContain('行事曆載入失敗')
    getCalendarMock.mockResolvedValueOnce([item()])
    buttonByText('重試')?.click()
    await flushPromises()
    expect(document.querySelector('.month-grid')).not.toBeNull()
  })

  it('shows a yellow conflict banner after saving an overlapping entry', async () => {
    const clash = item({ id: 5, source: 'event', kind: null, title: '期中讀書會' })
    createMock.mockResolvedValue({ entry: item({ id: 9 }), conflicts: [clash] })
    mountView()
    await flushPromises()

    buttonByText('新增行程')?.click()
    await flushPromises()
    const title = document.querySelector<HTMLInputElement>('#entry-title')
    if (!title) throw new Error('editor not open')
    title.value = '個人讀書'
    title.dispatchEvent(new Event('input'))
    await flushPromises()
    buttonByText('儲存')?.click()
    await flushPromises()

    const banner = document.querySelector('.cal__banner')
    expect(banner).not.toBeNull()
    expect(banner?.textContent).toContain('期中讀書會')
    expect(createMock).toHaveBeenCalledTimes(1)
  })

  it('clears the grid and shows an inline error with retry when a month reload fails', async () => {
    getCalendarMock.mockResolvedValueOnce([item()])
    mountView()
    await flushPromises()
    expect(document.querySelector('.month-grid')).not.toBeNull()

    getCalendarMock.mockRejectedValueOnce(new Error('boom'))
    document.querySelector<HTMLButtonElement>('button[aria-label="下個月"]')?.click()
    await flushPromises()
    expect(document.querySelector('.month-grid')).toBeNull()
    expect(document.body.textContent).toContain('行事曆載入失敗')

    getCalendarMock.mockResolvedValueOnce([])
    buttonByText('重試')?.click()
    await flushPromises()
    expect(document.querySelector('.month-grid')).not.toBeNull()
    expect(document.body.textContent).not.toContain('行事曆載入失敗')
  })

  it('moves the today marker when the page becomes visible on a new day', async () => {
    mountView()
    await flushPromises()
    expect(document.querySelector('[aria-current="date"]')?.getAttribute('data-date')).toBe('2026-12-10')

    vi.setSystemTime(new Date('2026-12-11T09:00:00'))
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(document.querySelector('[aria-current="date"]')?.getAttribute('data-date')).toBe('2026-12-11')
  })
})
