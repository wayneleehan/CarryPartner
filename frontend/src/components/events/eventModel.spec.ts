import { describe, expect, it } from 'vitest'
import type { EventSummary } from '@/api/types'
import {
  emptyEventForm,
  eventFormFromDetail,
  groupEventsByDay,
  hasEventFormErrors,
  parseEventId,
  toEventCreateIn,
  toEventUpdateIn,
  validateEventForm,
  type EventFormState,
} from './eventModel'

function validForm(overrides: Partial<EventFormState> = {}): EventFormState {
  return {
    ...emptyEventForm(),
    title: '期中複習讀書會',
    startDate: '2026-12-24',
    startTime: '19:00',
    endDate: '2026-12-24',
    endTime: '21:00',
    location: '圖書館 3F',
    ...overrides,
  }
}

describe('validateEventForm', () => {
  it('passes a complete form', () => {
    expect(validateEventForm(validForm())).toEqual({})
  })

  it('requires a title', () => {
    expect(validateEventForm(validForm({ title: '   ' })).title).toBeTruthy()
  })

  it('rejects an end time that is not after the start time', () => {
    const errors = validateEventForm(validForm({ endTime: '18:59' }))
    expect(errors.endTime).toContain('晚於開始時間')
  })

  it('rejects an end time equal to the start time', () => {
    expect(validateEventForm(validForm({ endTime: '19:00' })).endTime).toBeTruthy()
  })

  it('accepts an end date on a later day', () => {
    const errors = validateEventForm(validForm({ endDate: '2026-12-25', endTime: '01:00' }))
    expect(errors.endTime).toBeUndefined()
  })

  it('requires location or online url', () => {
    const errors = validateEventForm(validForm({ location: '', onlineUrl: '' }))
    expect(errors.location).toBeTruthy()
    expect(errors.onlineUrl).toBeTruthy()
  })

  it('accepts online url without location', () => {
    expect(validateEventForm(validForm({ location: '', onlineUrl: 'https://meet.example.com/abc' }))).toEqual({})
  })

  it('rejects a capacity outside 1–500 and non-integers', () => {
    expect(validateEventForm(validForm({ capacity: '0' })).capacity).toBeTruthy()
    expect(validateEventForm(validForm({ capacity: '501' })).capacity).toBeTruthy()
    expect(validateEventForm(validForm({ capacity: '2.5' })).capacity).toBeTruthy()
    expect(validateEventForm(validForm({ capacity: '' }))).toEqual({})
  })

  it('rejects a capacity below the current going count when editing', () => {
    const errors = validateEventForm(validForm({ capacity: '3' }), { goingCount: 5 })
    expect(errors.capacity).toContain('5 人')
    expect(validateEventForm(validForm({ capacity: '5' }), { goingCount: 5 })).toEqual({})
  })

  it('rejects an RSVP deadline after the start', () => {
    const errors = validateEventForm(validForm({ rsvpDate: '2026-12-24', rsvpTime: '19:30' }))
    expect(errors.rsvpDate).toBeTruthy()
    expect(validateEventForm(validForm({ rsvpDate: '2026-12-23', rsvpTime: '23:00' }))).toEqual({})
  })

  it('requires both parts of the RSVP deadline if either is filled', () => {
    expect(validateEventForm(validForm({ rsvpDate: '2026-12-20' })).rsvpTime).toBeTruthy()
    expect(validateEventForm(validForm({ rsvpTime: '10:00' })).rsvpDate).toBeTruthy()
  })

  it('reports whether any error exists', () => {
    expect(hasEventFormErrors({})).toBe(false)
    expect(hasEventFormErrors({ title: 'x' })).toBe(true)
  })
})

describe('request mapping', () => {
  it('builds DateTimeStr values and null community for public events', () => {
    const body = toEventCreateIn(validForm({ capacity: '8', rsvpDate: '2026-12-20', rsvpTime: '09:00' }))
    expect(body.community_id).toBeNull()
    expect(body.start_at).toBe('2026-12-24T19:00:00')
    expect(body.end_at).toBe('2026-12-24T21:00:00')
    expect(body.capacity).toBe(8)
    expect(body.rsvp_deadline).toBe('2026-12-20T09:00:00')
  })

  it('sends null capacity and deadline when left empty', () => {
    const body = toEventCreateIn(validForm({ communityId: '3' }))
    expect(body.community_id).toBe(3)
    expect(body.capacity).toBeNull()
    expect(body.rsvp_deadline).toBeNull()
  })

  it('update body omits community_id', () => {
    const body = toEventUpdateIn(validForm({ communityId: '3' }))
    expect('community_id' in body).toBe(false)
    expect(body.title).toBe('期中複習讀書會')
  })
})

describe('eventFormFromDetail', () => {
  it('maps a detail back into form state', () => {
    const state = eventFormFromDetail({
      id: 1,
      title: '讀書會',
      description: '說明',
      event_type: 'language',
      start_at: '2026-12-24T19:00:00',
      end_at: '2026-12-24T21:00:00',
      location: '',
      online_url: 'https://example.com',
      cover_url: null,
      capacity: null,
      going_count: 0,
      remaining: null,
      is_full: false,
      rsvp_deadline: '2026-12-23T18:00:00',
      rsvp_open: true,
      status: 'active',
      host: { id: 1, username: 'h', nickname: '主辦', avatar_url: null, school: '', department: '', grade: '' },
      community: { id: 7, name: '英文角' },
      tags: [{ id: 1, name: '英文', category: 'language' }],
      going_preview: [],
      my_rsvp: null,
      attendees_going: [],
      attendees_maybe: [],
      can_edit: true,
    })
    expect(state.communityId).toBe('7')
    expect(state.startTime).toBe('19:00')
    expect(state.rsvpDate).toBe('2026-12-23')
    expect(state.capacity).toBe('')
    expect(state.tags).toEqual([{ name: '英文', category: 'language' }])
  })
})

describe('parseEventId', () => {
  it('accepts positive integers only', () => {
    expect(parseEventId('12')).toBe(12)
    expect(parseEventId(['4', '5'])).toBe(4)
    expect(parseEventId('0')).toBeNull()
    expect(parseEventId('abc')).toBeNull()
    expect(parseEventId(undefined)).toBeNull()
  })
})

describe('groupEventsByDay', () => {
  const base: Omit<EventSummary, 'id' | 'title' | 'event_type' | 'start_at' | 'end_at'> = {
    location: '',
    online_url: '',
    cover_url: null,
    capacity: null,
    going_count: 0,
    remaining: null,
    is_full: false,
    rsvp_deadline: null,
    rsvp_open: true,
    status: 'active',
    host: { id: 1, username: 'h', nickname: 'h', avatar_url: null, school: '', department: '', grade: '' },
    community: null,
    tags: [],
    going_preview: [],
    my_rsvp: null,
  }

  it('groups adjacent events by start date with a weekday label', () => {
    const events: EventSummary[] = [
      { ...base, id: 1, title: 'a', event_type: 'study', start_at: '2026-12-24T19:00:00', end_at: '2026-12-24T20:00:00' },
      { ...base, id: 2, title: 'b', event_type: 'sport', start_at: '2026-12-24T21:00:00', end_at: '2026-12-24T22:00:00' },
      { ...base, id: 3, title: 'c', event_type: 'other', start_at: '2026-12-26T10:00:00', end_at: '2026-12-26T11:00:00' },
    ]
    const groups = groupEventsByDay(events)
    expect(groups.map((g) => g.label)).toEqual(['12月24日 週四', '12月26日 週六'])
    expect(groups[0].events.map((e) => e.id)).toEqual([1, 2])
  })
})
