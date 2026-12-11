import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import EventList from './EventList.vue'
import type { EventSummary } from '@/api/types'

function makeEvent(id: number, start_at: string): EventSummary {
  return {
    id,
    title: `活動 ${id}`,
    event_type: 'study',
    start_at,
    end_at: start_at.replace('19:', '21:'),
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
    host: { id: 1, username: 'h', nickname: '主辦', avatar_url: null, school: '', department: '', grade: '' },
    community: null,
    tags: [],
    going_preview: [],
    my_rsvp: null,
  }
}

describe('EventList', () => {
  it('renders one heading per day and emits open with the event id', async () => {
    const w = mount(EventList, {
      global: {},
      props: {
        events: [
          makeEvent(1, '2026-12-24T19:00:00'),
          makeEvent(2, '2026-12-24T20:00:00'),
          makeEvent(3, '2026-12-26T19:00:00'),
        ],
      },
    })
    const days = w.findAll('.event-list__day').map((h) => h.text())
    expect(days).toEqual(['12月24日 週四', '12月26日 週六'])
    expect(w.findAll('.event-row')).toHaveLength(3)

    await w.findAll('.event-row')[2].trigger('click')
    expect(w.emitted('open')).toEqual([[3]])
  })
})
