import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Me, Profile } from '@/api/types'
import { getProfile } from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import MeView from './MeView.vue'

vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() } }))
vi.mock('@/api/users', () => ({ getProfile: vi.fn() }))

const panelStub = (name: string) => ({ name, render: () => null })
const stubs = {
  MeOverview: panelStub('MeOverview'),
  SavedPeoplePanel: panelStub('SavedPeoplePanel'),
  SavedPostsPanel: panelStub('SavedPostsPanel'),
  MyPostsPanel: panelStub('MyPostsPanel'),
  MyCommunitiesPanel: panelStub('MyCommunitiesPanel'),
  MyEventsPanel: panelStub('MyEventsPanel'),
  ExchangePanel: panelStub('ExchangePanel'),
  BadgesPanel: panelStub('BadgesPanel'),
}

const profile = {
  id: 1,
  nickname: '小美',
  avatar_url: null,
  school: '測試大學',
  department: '資管系',
  grade: '大二',
  bio: '',
  stats: { connection_count: 4, exchange_count: 2, badge_count: 1 },
} as unknown as Profile

let wrapper: VueWrapper | undefined

async function mountAt(url: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().me = { id: 1, username: 'mei', email: 'mei@example.com' } as unknown as Me
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/me', name: 'me', component: MeView },
      { path: '/me/calendar', component: page },
      { path: '/me/settings', component: page },
      { path: '/me/profile/edit', component: page },
      { path: '/connections', component: page },
    ],
  })
  await router.push(url)
  await router.isReady()
  wrapper = mount(MeView, { global: { plugins: [pinia, router], stubs } })
  await flushPromises()
  return { page: wrapper, router }
}

describe('MeView', () => {
  beforeEach(() => {
    vi.mocked(getProfile).mockReset()
    vi.mocked(getProfile).mockResolvedValue(profile)
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
  })

  it('shows the header and a grouped list linking to every sub-view', async () => {
    const { page } = await mountAt('/me')
    expect(page.find('.me-name').text()).toBe('小美')
    const hrefs = page.findAll('.me-row').map((a) => a.attributes('href'))
    expect(hrefs).toEqual([
      '/me?tab=overview',
      '/connections',
      '/me/calendar',
      '/me?tab=saved-people',
      '/me?tab=saved-posts',
      '/me?tab=my-posts',
      '/me?tab=communities',
      '/me?tab=events',
      '/me?tab=exchanges',
      '/me?tab=badges',
      '/me/settings',
    ])
  })

  it('keeps ?tab= deep links working and offers a back link to the list', async () => {
    const { page, router } = await mountAt('/me?tab=exchanges')
    expect(page.findComponent({ name: 'ExchangePanel' }).exists()).toBe(true)
    expect(page.find('.me-row').exists()).toBe(false)
    expect(page.find('.subbar__title').text()).toBe('交流紀錄')

    await page.find('.subbar__back').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBeUndefined()
    expect(page.findAll('.me-row')).toHaveLength(11)
  })

  it('falls back to the list for an unknown tab', async () => {
    const { page } = await mountAt('/me?tab=nope')
    expect(page.findAll('.me-row')).toHaveLength(11)
  })
})
