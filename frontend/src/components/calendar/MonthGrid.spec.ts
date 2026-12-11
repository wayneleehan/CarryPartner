import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import MonthGrid from './MonthGrid.vue'
import { itemsByDay, monthMatrix } from './calendarMath'
import type { CalendarItem } from '@/api/types'

const matrix = monthMatrix(2026, 12)

function item(overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    source: 'entry',
    id: 1,
    title: '讀書',
    start_at: '2026-12-10T19:00:00',
    end_at: '2026-12-10T21:00:00',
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

let wrapper: VueWrapper | undefined
const originalMatchMedia = window.matchMedia

function setNarrow(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes('max-width: 599px'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

function mountGrid(items: CalendarItem[] = []): VueWrapper {
  wrapper = mount(MonthGrid, {
    props: {
      matrix,
      itemsByDay: itemsByDay(items, matrix),
      month: '2026-12',
      today: '2026-12-10',
      selected: '2026-12-10',
    },
    attachTo: document.body,
  })
  return wrapper
}

function keydown(date: string, key: string): void {
  document
    .querySelector<HTMLElement>(`[data-date="${date}"]`)
    ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  window.matchMedia = originalMatchMedia
})

describe('MonthGrid', () => {
  it('exposes grid semantics with a descriptive label and aria-current on today', () => {
    mountGrid([item()])
    const today = document.querySelector('[aria-current="date"]')
    expect(today?.getAttribute('aria-label')).toBe('12月10日 週四，1 個行程')
    expect(document.querySelectorAll('[role="columnheader"]')).toHaveLength(7)
    expect(document.querySelector('[role="grid"]')).not.toBeNull()
  })

  it('uses a roving tabindex that starts on the selected day', () => {
    mountGrid()
    const tabbable = document.querySelectorAll('[tabindex="0"]')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0].getAttribute('data-date')).toBe('2026-12-10')
  })

  it('moves by day and week with arrow keys and emits select', () => {
    const w = mountGrid()
    keydown('2026-12-10', 'ArrowRight')
    keydown('2026-12-10', 'ArrowDown')
    expect(w.emitted('select')?.map((e) => e[0])).toEqual(['2026-12-11', '2026-12-18'])
  })

  it('moves to the week edges with Home and End (Monday to Sunday)', () => {
    const w = mountGrid()
    keydown('2026-12-10', 'Home')
    keydown('2026-12-10', 'End')
    expect(w.emitted('select')?.map((e) => e[0])).toEqual(['2026-12-07', '2026-12-13'])
  })

  it('moves by month with PageUp and PageDown', () => {
    const w = mountGrid()
    keydown('2026-12-10', 'PageDown')
    keydown('2026-12-10', 'PageUp')
    expect(w.emitted('select')?.map((e) => e[0])).toEqual(['2027-01-10', '2026-12-10'])
  })

  it('renders item dots as non-interactive spans below 600px', () => {
    setNarrow(true)
    mountGrid([item(), item({ id: 2 })])
    expect(document.querySelectorAll('.cell__bars .dot')).toHaveLength(2)
    expect(document.querySelector('.cell__bars button')).toBeNull()
  })
})
