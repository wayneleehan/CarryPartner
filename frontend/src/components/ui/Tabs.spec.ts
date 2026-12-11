import { describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import Tabs from './Tabs.vue'

const page = { render: () => null }

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/connections', component: page },
      { path: '/other', component: page },
    ],
  })
}

const routeTabs = [
  { key: 'sent', label: '已送出', to: { path: '/connections', query: { tab: 'sent' } } },
  { key: 'received', label: '收到', to: { path: '/connections', query: { tab: 'received' } } },
  { key: 'all', label: '全部', to: '/connections' },
]

async function mountAt(url: string) {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  const wrapper = mount(Tabs, {
    props: { routes: routeTabs },
    global: { plugins: [router] },
  })
  return { wrapper, router }
}

function activeKey(wrapper: ReturnType<typeof mount>): string | undefined {
  return wrapper.find('.tabs__tab.is-active').attributes('data-key')
}

describe('Tabs routes mode', () => {
  it('selects the tab whose query matches', async () => {
    const { wrapper } = await mountAt('/connections?tab=received')
    expect(activeKey(wrapper)).toBe('received')
    wrapper.unmount()
  })

  it('a tab without query is active only when no query-specific tab matches', async () => {
    const { wrapper } = await mountAt('/connections')
    expect(activeKey(wrapper)).toBe('all')
    wrapper.unmount()
  })

  it('array query values do not match a single-value tab', async () => {
    const { wrapper } = await mountAt('/connections?tab=received&tab=sent')
    expect(activeKey(wrapper)).toBe('all')
    wrapper.unmount()
  })

  it('null query values (?tab with no value) do not match a single-value tab', async () => {
    const { wrapper } = await mountAt('/connections?tab')
    expect(activeKey(wrapper)).toBe('all')
    wrapper.unmount()
  })

  it('updates the active tab when the route changes', async () => {
    const { wrapper, router } = await mountAt('/connections')
    await router.push('/connections?tab=sent')
    await flushPromises()
    expect(activeKey(wrapper)).toBe('sent')
    wrapper.unmount()
  })
})

describe('Tabs modelValue mode', () => {
  const tabs = [
    { key: 'a', label: 'A' },
    { key: 'b', label: 'B' },
    { key: 'c', label: 'C' },
  ]

  it('renders role=tablist on the root element without a nav wrapper', () => {
    const wrapper = mount(Tabs, { props: { tabs, modelValue: 'a' } })
    expect(wrapper.find('[role="tablist"]').element.tagName).toBe('DIV')
    expect(wrapper.find('nav').exists()).toBe(false)
  })

  it('uses roving tabindex: only the selected tab is tabbable', () => {
    const wrapper = mount(Tabs, { props: { tabs, modelValue: 'b' } })
    const buttons = wrapper.findAll('[role="tab"]')
    expect(buttons.map((b) => b.attributes('tabindex'))).toEqual(['-1', '0', '-1'])
  })

  it('ArrowRight and ArrowLeft move the selection and wrap around', async () => {
    const wrapper = mount(Tabs, { props: { tabs, modelValue: 'a' } })
    const list = wrapper.find('[role="tablist"]')

    await list.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('update:modelValue')![0]).toEqual(['b'])

    await list.trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.emitted('update:modelValue')![1]).toEqual(['c'])
  })

  describe('variant', () => {
    const items = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ key: `k${i}`, label: `分頁${i}` }))

    it('auto: <=4 items segmented, >4 items chips', () => {
      const few = mount(Tabs, { props: { tabs: items(3), modelValue: 'k0' } })
      expect(few.classes()).toContain('tabs--segmented')
      const many = mount(Tabs, { props: { tabs: items(6), modelValue: 'k0' } })
      expect(many.classes()).toContain('tabs--chips')
    })

    it('explicit variant overrides the automatic choice', () => {
      for (const variant of ['underline', 'segmented', 'chips'] as const) {
        const w = mount(Tabs, { props: { tabs: items(3), modelValue: 'k0', variant } })
        expect(w.classes()).toContain(`tabs--${variant}`)
      }
    })
  })
})
