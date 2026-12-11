import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import EventRow from './EventRow.vue'
import type { EventSummary } from '@/api/types'

function makeEvent(overrides: Partial<EventSummary> = {}): EventSummary {
  return {
    id: 1,
    title: '期中複習讀書會',
    event_type: 'study',
    start_at: '2026-12-12T19:00:00',
    end_at: '2026-12-12T21:00:00',
    location: '圖書館 3F',
    online_url: '',
    cover_url: null,
    capacity: 10,
    going_count: 3,
    remaining: 7,
    is_full: false,
    rsvp_deadline: null,
    rsvp_open: true,
    status: 'active',
    host: { id: 9, username: 'host', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
    community: null,
    tags: [],
    going_preview: [],
    my_rsvp: null,
    ...overrides,
  }
}

describe('EventRow', () => {
  it('shows the weekday, time, bold title and host', () => {
    const w = mount(EventRow, { props: { event: makeEvent() } })
    expect(w.text()).toContain('週六 19:00')
    expect(w.find('.er-title').text()).toBe('期中複習讀書會')
    expect(w.find('.er-meta').text()).toContain('小安')
    expect(w.find('.er-meta').text()).toContain('獨立活動')
  })

  it('shows 已額滿 when full and no cancelled marker', () => {
    const w = mount(EventRow, { props: { event: makeEvent({ is_full: true, remaining: 0, going_count: 10 }) } })
    expect(w.text()).toContain('已額滿')
    expect(w.text()).not.toContain('已取消')
    expect(w.text()).not.toContain('候補')
  })

  it('cancelled event: strikethrough class and 已取消 label', () => {
    const w = mount(EventRow, { props: { event: makeEvent({ status: 'cancelled' }) } })
    expect(w.classes()).toContain('is-cancelled')
    expect(w.text()).toContain('已取消')
  })

  it('emits open when clicked', async () => {
    const w = mount(EventRow, { props: { event: makeEvent() } })
    await w.trigger('click')
    expect(w.emitted('open')).toHaveLength(1)
  })
})
