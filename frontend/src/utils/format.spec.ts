import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatDateTime, formatTimeRange, fromNow, monthAbbr, weekdayZh } from './format'

// 2026-12-10 為星期四
const NOW = new Date(2026, 11, 10, 12, 0, 0)

describe('format utils', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('weekdayZh returns the Chinese weekday character', () => {
    expect(weekdayZh('2026-12-10')).toBe('四')
    expect(weekdayZh('2026-12-13')).toBe('日')
  })

  it('monthAbbr returns uppercase English month abbreviations', () => {
    expect(monthAbbr('2026-01-05')).toBe('JAN')
    expect(monthAbbr('2026-12-10')).toBe('DEC')
  })

  it('formatDateTime renders M/D（週X）HH:mm', () => {
    expect(formatDateTime('2026-12-10T19:30:00')).toBe('12/10（週四）19:30')
    expect(formatDateTime('2026-03-01T08:05:00')).toBe('3/1（週日）08:05')
  })

  it('formatTimeRange collapses the end time on the same day', () => {
    expect(formatTimeRange('2026-12-10T19:00:00', '2026-12-10T21:00:00')).toBe(
      '12/10（週四）19:00–21:00',
    )
  })

  it('formatTimeRange shows both dates when the range crosses midnight', () => {
    expect(formatTimeRange('2026-12-10T23:00:00', '2026-12-11T01:00:00')).toBe(
      '12/10（週四）23:00–12/11（週五）01:00',
    )
  })

  it('fromNow covers each level', () => {
    expect(fromNow('2026-12-10T11:59:30')).toBe('剛剛')
    expect(fromNow('2026-12-10T11:50:00')).toBe('10 分鐘前')
    expect(fromNow('2026-12-10T09:00:00')).toBe('3 小時前')
    expect(fromNow('2026-12-08T12:00:00')).toBe('2 天前')
    expect(fromNow('2026-11-01T12:00:00')).toBe('11/1')
  })
})
