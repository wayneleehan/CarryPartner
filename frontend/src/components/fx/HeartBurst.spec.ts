import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import HeartBurst from './HeartBurst.vue'

describe('HeartBurst', () => {
  it('renders 6 aria-hidden particles and burst() animates each, plus the button', () => {
    const animate = vi.fn()
    Element.prototype.animate = animate as never
    const w = mount(HeartBurst)
    expect(w.element.getAttribute('aria-hidden')).toBe('true')
    expect(w.findAll('.heart-burst__p')).toHaveLength(6)
    const btn = document.createElement('button')
    ;(w.vm as unknown as { burst: (b?: HTMLElement) => void }).burst(btn)
    expect(animate).toHaveBeenCalledTimes(7)
  })

  it('burst() is a no-op without WAAPI (jsdom)', () => {
    delete (Element.prototype as { animate?: unknown }).animate
    const w = mount(HeartBurst)
    expect(() => (w.vm as unknown as { burst: () => void }).burst()).not.toThrow()
  })
})
