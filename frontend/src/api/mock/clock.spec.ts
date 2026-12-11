import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addMinutes, at, nowStr, todayTaipei } from './clock'

describe('clock (台北 UTC+8)', () => {
  beforeEach(() => {
    // 只假造 Date，不動 setTimeout
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('換算成台北日期：UTC 20:00 已是隔天台北 04:00', () => {
    vi.setSystemTime(new Date('2026-12-10T20:00:00Z'))
    expect(todayTaipei()).toBe('2026-12-11')
    expect(nowStr()).toBe('2026-12-11T04:00:00')
  })

  it('at(1, "19:00") 回傳明天台北 19:00 的 naive 字串', () => {
    vi.setSystemTime(new Date('2026-12-10T00:00:00Z'))
    expect(todayTaipei()).toBe('2026-12-10')
    expect(at(1, '19:00')).toBe('2026-12-11T19:00:00')
    expect(at(0, '09:05')).toBe('2026-12-10T09:05:00')
    expect(at(-7, '19:00:30')).toBe('2026-12-03T19:00:30')
  })

  it('at 跨月與跨年正確', () => {
    vi.setSystemTime(new Date('2026-12-10T00:00:00Z'))
    expect(at(22, '00:00')).toBe('2027-01-01T00:00:00')
  })

  it('addMinutes 跨日、跨月、跨年', () => {
    expect(addMinutes('2026-12-10T23:30:00', 45)).toBe('2026-12-11T00:15:00')
    expect(addMinutes('2026-12-31T23:50:00', 20)).toBe('2027-01-01T00:10:00')
    expect(addMinutes('2026-12-10T10:00:00', -90)).toBe('2026-12-10T08:30:00')
  })

  it('同格式字串可直接比較大小', () => {
    expect('2026-12-10T19:00:00' < '2026-12-11T09:00:00').toBe(true)
  })
})
