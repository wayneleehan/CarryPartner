import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import MobileTabBar from './MobileTabBar.vue'
import { useRealtimeStore } from '@/stores/realtime'

// 避免經 realtime store 載入真實 router（其 lazy import 與本測試無關）
vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() } }))

const Stub = { template: '<div />' }

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: Stub }],
  })
  await router.push(path)
  await router.isReady()
  return mount(MobileTabBar, { global: { plugins: [router] } })
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('MobileTabBar', () => {
  it('renders five tabs in order', async () => {
    const wrapper = await mountAt('/match')
    const labels = wrapper.findAll('.tab-bar__label').map((l) => l.text())
    expect(labels).toEqual(['配對', '論壇', '社群', '訊息', '我的'])
  })

  it('marks the current tab with aria-current and the active class', async () => {
    const wrapper = await mountAt('/forum/12')
    const active = wrapper.findAll('.tab-bar__item.is-active')
    expect(active).toHaveLength(1)
    expect(active[0]?.text()).toContain('論壇')
    expect(active[0]?.attributes('aria-current')).toBe('page')
  })

  it('keeps 社群 highlighted under /events', async () => {
    const wrapper = await mountAt('/events/3')
    expect(wrapper.find('.tab-bar__item.is-active').text()).toContain('社群')
  })

  it('highlights nothing for /connections', async () => {
    const wrapper = await mountAt('/connections')
    expect(wrapper.findAll('.tab-bar__item.is-active')).toHaveLength(0)
  })

  it('shows the unread badge only on 訊息', async () => {
    const wrapper = await mountAt('/match')
    expect(wrapper.find('.tab-bar__badge').exists()).toBe(false)
    useRealtimeStore().unreadTotal = 120
    await wrapper.vm.$nextTick()
    const badges = wrapper.findAll('.tab-bar__badge')
    expect(badges).toHaveLength(1)
    expect(badges[0]?.text()).toBe('99+')
    expect(wrapper.findAll('.tab-bar__item')[3]?.find('.tab-bar__badge').exists()).toBe(true)
  })
})
