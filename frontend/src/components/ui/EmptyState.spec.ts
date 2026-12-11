import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import EmptyState from './EmptyState.vue'

describe('EmptyState', () => {
  it('renders title, text and action slot without an emoji by default', () => {
    const w = mount(EmptyState, {
      props: { title: '還沒有邀請', text: '之後會出現在這裡' },
      slots: { action: '<button class="go">去配對</button>' },
    })
    expect(w.text()).toContain('還沒有邀請')
    expect(w.text()).toContain('之後會出現在這裡')
    expect(w.find('.go').exists()).toBe(true)
    expect(w.find('.empty-blob').exists()).toBe(false)
  })

  it('renders an aria-hidden emoji blob above the title when `emoji` is given', () => {
    const w = mount(EmptyState, { props: { title: '沒有訊息', emoji: 'no-messages' } })
    const blob = w.find('.empty-blob')
    expect(blob.exists()).toBe(true)
    expect(blob.attributes('aria-hidden')).toBe('true')
    expect(blob.find('.emoji').exists()).toBe(true)
    expect(w.html().indexOf('empty-blob')).toBeLessThan(w.html().indexOf('沒有訊息'))
  })
})
