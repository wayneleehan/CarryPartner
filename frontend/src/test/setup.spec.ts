import { describe, expect, it } from 'vitest'

describe('test setup', () => {
  it('stubs matchMedia and IntersectionObserver', () => {
    expect(window.matchMedia).toBeDefined()
    expect(window.matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(false)
    expect(globalThis.IntersectionObserver).toBeDefined()
    expect(globalThis.ResizeObserver).toBeDefined()
  })

  it('forces the real API path by default', () => {
    expect(import.meta.env.VITE_USE_MOCK).toBe('false')
  })
})
