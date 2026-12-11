import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOAST_DURATION_MS, useToastStore } from './toast'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('toast store', () => {
  it('auto-dismisses after 4 seconds', () => {
    const toast = useToastStore()
    toast.push({ text: '已送出邀請', kind: 'success' })

    vi.advanceTimersByTime(TOAST_DURATION_MS - 1)
    expect(toast.items).toHaveLength(1)

    vi.advanceTimersByTime(1)
    expect(toast.items).toHaveLength(0)
  })

  it('defaults kind to info and returns the new id', () => {
    const toast = useToastStore()
    const id = toast.push({ text: '提示' })
    expect(toast.items[0]).toEqual({ id, text: '提示', kind: 'info' })
  })

  it('dismiss removes only the given toast and clears its timer', () => {
    const toast = useToastStore()
    const first = toast.push({ text: 'A', kind: 'error' })
    toast.push({ text: 'B' })

    toast.dismiss(first)
    expect(toast.items.map((i) => i.text)).toEqual(['B'])

    // 已手動關閉的 A 其計時器不應再影響 B
    vi.advanceTimersByTime(TOAST_DURATION_MS - 1)
    expect(toast.items.map((i) => i.text)).toEqual(['B'])
    vi.advanceTimersByTime(1)
    expect(toast.items).toHaveLength(0)
  })
})
