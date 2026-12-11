import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import SidePeek from './SidePeek.vue'

const originalMatchMedia = window.matchMedia
let wrapper: VueWrapper | undefined

function stubViewport(narrow: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: narrow && query.includes('max-width: 767px'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

beforeEach(() => {
  stubViewport(false)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  window.matchMedia = originalMatchMedia
  document.body.style.overflow = ''
})

describe('SidePeek', () => {
  it('renders the right-side panel on wide screens', () => {
    wrapper = mount(SidePeek, {
      props: { open: true, title: '活動' },
      slots: { default: '<p>內容</p>' },
      attachTo: document.body,
    })
    expect(document.querySelector('.side-peek')).not.toBeNull()
    expect(document.querySelector('.bottom-sheet')).toBeNull()
  })

  it('renders as a bottom sheet on narrow screens', () => {
    stubViewport(true)
    wrapper = mount(SidePeek, {
      props: { open: true, title: '活動' },
      slots: { default: '<p>內容</p>' },
      attachTo: document.body,
    })
    expect(document.querySelector('.bottom-sheet')).not.toBeNull()
    expect(document.querySelector('.bottom-sheet__panel')).not.toBeNull()
    expect(document.querySelector('.side-peek')).toBeNull()
  })

  it('emits close on Escape', () => {
    wrapper = mount(SidePeek, {
      props: { open: true, title: '活動' },
      attachTo: document.body,
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('on narrow screens Escape closes once (only the inner BottomSheet handles it)', () => {
    stubViewport(true)
    wrapper = mount(SidePeek, {
      props: { open: true, title: '活動' },
      attachTo: document.body,
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})
