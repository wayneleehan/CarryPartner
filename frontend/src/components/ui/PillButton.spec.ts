import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import PillButton from './PillButton.vue'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/login', component: { render: () => null } },
    ],
  })
}

describe('PillButton', () => {
  it('renders the three variants with matching classes', () => {
    for (const variant of ['outline', 'solid', 'ghost', 'accent', 'danger'] as const) {
      const w = mount(PillButton, { props: { variant }, slots: { default: '送出' } })
      expect(w.classes()).toContain(`pill--${variant}`)
      expect(w.text()).toContain('送出')
    }
  })

  it('defaults to outline and emits click when enabled', async () => {
    const w = mount(PillButton, { slots: { default: 'OK' } })
    expect(w.classes()).toContain('pill--outline')
    expect(w.element.tagName).toBe('BUTTON')
    await w.trigger('click')
    expect(w.emitted('click')).toHaveLength(1)
  })

  it('disabled: native disabled, no click emitted', async () => {
    const w = mount(PillButton, { props: { disabled: true }, slots: { default: 'OK' } })
    expect(w.attributes('disabled')).toBeDefined()
    expect(w.classes()).toContain('is-disabled')
    await w.trigger('click')
    expect(w.emitted('click')).toBeUndefined()
  })

  it('loading: disabled, shows three dots, no click emitted', async () => {
    const w = mount(PillButton, { props: { loading: true }, slots: { default: 'OK' } })
    expect(w.findAll('.pill-dots i')).toHaveLength(3)
    expect(w.attributes('aria-busy')).toBe('true')
    expect(w.attributes('disabled')).toBeDefined()
    await w.trigger('click')
    expect(w.emitted('click')).toBeUndefined()
  })

  it('renders a RouterLink when `to` is given', async () => {
    const router = makeRouter()
    router.push('/')
    await router.isReady()
    const w = mount(PillButton, {
      props: { to: '/login' },
      slots: { default: '回到登入' },
      global: { plugins: [router] },
    })
    expect(w.element.tagName).toBe('A')
    expect(w.attributes('href')).toBe('/login')
    expect(w.text()).toContain('回到登入')
  })

  it('disabled `to` renders inert: no link, not a tab stop, no navigation', async () => {
    const router = makeRouter()
    router.push('/')
    await router.isReady()
    const w = mount(PillButton, {
      props: { to: '/login', disabled: true },
      slots: { default: '回到登入' },
      global: { plugins: [router] },
    })
    expect(w.element.tagName).toBe('SPAN')
    expect(w.attributes('href')).toBeUndefined()
    expect(w.attributes('tabindex')).toBe('-1')
    expect(w.attributes('aria-disabled')).toBe('true')
    await w.trigger('click')
    expect(w.emitted('click')).toBeUndefined()
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('loading `href` renders inert (no anchor, no click emitted)', async () => {
    const w = mount(PillButton, {
      props: { href: 'https://example.com', loading: true },
      slots: { default: '送出' },
    })
    expect(w.element.tagName).toBe('SPAN')
    expect(w.attributes('href')).toBeUndefined()
    await w.trigger('click')
    expect(w.emitted('click')).toBeUndefined()
  })
})
