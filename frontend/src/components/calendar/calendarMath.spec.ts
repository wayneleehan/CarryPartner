import { describe, expect, it } from 'vitest'
import type { CalendarItem } from '@/api/types'
import {
  dateLabel,
  groupByStartDate,
  itemVariant,
  itemsByDay,
  matrixRange,
  monthMatrix,
  monthTitle,
  overlaps,
  shiftMonth,
  timeLabel,
} from './calendarMath'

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

describe('monthMatrix', () => {
  it('always returns 6 Monday-first weeks of 7 days', () => {
    const m = monthMatrix(2026, 12)
    expect(m).toHaveLength(6)
    m.forEach((row) => expect(row).toHaveLength(7))
  })

  it('starts on the Monday of the week containing the 1st', () => {
    // 2026-12-01 是週二，所以第一格是 2026-11-30（週一）
    const m = monthMatrix(2026, 12)
    expect(m[0][0]).toBe('2026-11-30')
    expect(m[0][1]).toBe('2026-12-01')
    expect(m[5][6]).toBe('2027-01-10')
  })

  it('starts on the 1st when the 1st is a Monday', () => {
    // 2026-06-01 是週一
    expect(monthMatrix(2026, 6)[0][0]).toBe('2026-06-01')
  })

  it('covers the whole month with consecutive days', () => {
    const flat = monthMatrix(2026, 2).flat()
    for (let i = 1; i < flat.length; i += 1) {
      const prev = new Date(`${flat[i - 1]}T00:00:00`).getTime()
      const cur = new Date(`${flat[i]}T00:00:00`).getTime()
      expect(cur - prev).toBe(24 * 60 * 60 * 1000)
    }
    expect(flat).toContain('2026-02-01')
    expect(flat).toContain('2026-02-28')
  })
})

describe('matrixRange', () => {
  it('returns first and last cell dates', () => {
    expect(matrixRange(monthMatrix(2026, 12))).toEqual({ start: '2026-11-30', end: '2027-01-10' })
  })
})

describe('itemsByDay', () => {
  const matrix = monthMatrix(2026, 12)

  it('lists a cross-day item on every day it spans', () => {
    const cross = item({ start_at: '2026-12-10T22:00:00', end_at: '2026-12-12T01:00:00' })
    const map = itemsByDay([cross], matrix)
    expect(map['2026-12-10']).toEqual([cross])
    expect(map['2026-12-11']).toEqual([cross])
    expect(map['2026-12-12']).toEqual([cross])
    expect(map['2026-12-13']).toEqual([])
    expect(map['2026-12-09']).toEqual([])
  })

  it('does not put an item ending exactly at midnight on the next day', () => {
    const late = item({ start_at: '2026-12-10T23:00:00', end_at: '2026-12-11T00:00:00' })
    const map = itemsByDay([late], matrix)
    expect(map['2026-12-10']).toHaveLength(1)
    expect(map['2026-12-11']).toHaveLength(0)
  })

  it('sorts items within a day by start time', () => {
    const a = item({ id: 1, start_at: '2026-12-10T20:00:00', end_at: '2026-12-10T21:00:00' })
    const b = item({ id: 2, start_at: '2026-12-10T09:00:00', end_at: '2026-12-10T10:00:00' })
    expect(itemsByDay([a, b], matrix)['2026-12-10'].map((i) => i.id)).toEqual([2, 1])
  })

  it('ignores items outside the matrix', () => {
    const far = item({ start_at: '2027-03-01T10:00:00', end_at: '2027-03-01T11:00:00' })
    const map = itemsByDay([far], matrix)
    expect(Object.values(map).every((list) => list.length === 0)).toBe(true)
  })
})

describe('groupByStartDate', () => {
  it('groups by start date in ascending order and keeps cross-day items once', () => {
    const groups = groupByStartDate([
      item({ id: 3, start_at: '2026-12-12T10:00:00', end_at: '2026-12-12T11:00:00' }),
      item({ id: 1, start_at: '2026-12-10T19:00:00', end_at: '2026-12-10T21:00:00' }),
      item({ id: 2, start_at: '2026-12-10T08:00:00', end_at: '2026-12-11T09:00:00' }),
    ])
    expect(groups.map((g) => g.date)).toEqual(['2026-12-10', '2026-12-12'])
    expect(groups[0].items.map((i) => i.id)).toEqual([2, 1])
  })
})

describe('overlaps (§11.2)', () => {
  const a = { start_at: '2026-12-10T10:00:00', end_at: '2026-12-10T12:00:00' }

  it('detects a real overlap', () => {
    expect(overlaps(a, { start_at: '2026-12-10T11:00:00', end_at: '2026-12-10T13:00:00' })).toBe(true)
  })

  it('treats back-to-back intervals as non-overlapping', () => {
    expect(overlaps(a, { start_at: '2026-12-10T12:00:00', end_at: '2026-12-10T13:00:00' })).toBe(false)
    expect(overlaps(a, { start_at: '2026-12-10T09:00:00', end_at: '2026-12-10T10:00:00' })).toBe(false)
  })

  it('detects containment', () => {
    expect(overlaps(a, { start_at: '2026-12-10T10:30:00', end_at: '2026-12-10T11:00:00' })).toBe(true)
  })
})

describe('itemVariant', () => {
  it('maps source and kind to the visual variant', () => {
    expect(itemVariant(item({ source: 'event', kind: null }))).toBe('event')
    expect(itemVariant(item({ kind: 'study' }))).toBe('study')
    expect(itemVariant(item({ kind: 'exchange' }))).toBe('exchange')
    expect(itemVariant(item({ kind: 'other' }))).toBe('other')
  })
})

describe('labels', () => {
  it('formats the month title and shifts months across year boundaries', () => {
    expect(monthTitle('2026-12')).toBe('2026 年 12 月')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
  })

  it('formats date labels with Monday-first weekday names', () => {
    expect(dateLabel('2026-12-10')).toBe('12/10（週四）')
    expect(dateLabel('2026-12-13')).toBe('12/13（週日）')
  })

  it('formats same-day and cross-day time labels', () => {
    expect(timeLabel({ start_at: '2026-12-10T19:00:00', end_at: '2026-12-10T21:30:00' })).toBe('19:00–21:30')
    expect(timeLabel({ start_at: '2026-12-10T22:00:00', end_at: '2026-12-11T01:00:00' })).toBe(
      '12/10 22:00–12/11 01:00',
    )
  })
})
