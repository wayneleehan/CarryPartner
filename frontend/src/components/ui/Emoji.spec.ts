import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Emoji from './Emoji.vue'
import { EMOJI_REGISTRY, type EmojiName } from './emoji'

describe('Emoji', () => {
  it('renders a registered emoji as aria-hidden svg at the given size', () => {
    const w = mount(Emoji, { props: { name: 'explainer', size: 40 } })
    const el = w.element
    expect(el.tagName.toLowerCase()).toBe('svg')
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.getAttribute('width')).toBe('40px')
  })

  it('does not throw on an unknown name and stays aria-hidden', () => {
    const w = mount(Emoji, { props: { name: 'nope' as unknown as EmojiName } })
    expect(w.element.getAttribute('aria-hidden')).toBe('true')
  })

  it('resolves every registry key', () => {
    for (const name of Object.keys(EMOJI_REGISTRY)) {
      const w = mount(Emoji, { props: { name: name as EmojiName } })
      expect(w.element.tagName.toLowerCase()).toBe('svg')
    }
  })
})
