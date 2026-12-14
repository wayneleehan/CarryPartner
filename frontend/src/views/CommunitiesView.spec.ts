import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { getRecommendedCommunities, listCommunities } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunitySummary } from '@/api/types'
import CommunitiesView from './CommunitiesView.vue'

vi.mock('@/api/communities', () => ({
  listCommunities: vi.fn(),
  getRecommendedCommunities: vi.fn(),
}))

function community(id: number, name: string): CommunitySummary {
  return {
    id,
    name,
    avatar_url: null,
    category: 'skill',
    excerpt: '',
    visibility: 'public',
    member_count: 3,
    max_members: 50,
    tags: [],
    member_preview: [],
    my_role: null,
    my_request_status: null,
    created_at: '2026-12-01T10:00:00',
  }
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/communities', name: 'communities', component: CommunitiesView },
      { path: '/communities/new', name: 'community-new', component: { template: '<div />' } },
      { path: '/communities/:id', name: 'community', component: { template: '<div />' } },
    ],
  })
}

describe('CommunitiesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(listCommunities).mockReset()
    vi.mocked(getRecommendedCommunities).mockReset()
  })

  it('loads the list, recommendations and topic counts on mount', async () => {
    vi.mocked(listCommunities).mockImplementation(async (q) =>
      q.page_size === 1
        ? { items: [], total: 2, page: 1, page_size: 1 }
        : { items: [community(1, 'Python 初學者交流')], total: 1, page: 1, page_size: 12 },
    )
    vi.mocked(getRecommendedCommunities).mockResolvedValue([community(2, '校園攝影同好會')])

    const router = makeRouter()
    await router.push('/communities')
    await router.isReady()
    const wrapper = mount(CommunitiesView, {
      global: { plugins: [router] },
    })
    await flushPromises()

    expect(listCommunities).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'popular', page: 1, page_size: 12 }),
    )
    expect(wrapper.text()).toContain('Python 初學者交流')
    expect(wrapper.text()).toContain('校園攝影同好會')
    expect(wrapper.text()).toContain('2 個社群')
  })

  it('shows a retry state when the list fails and retries on click', async () => {
    vi.mocked(listCommunities).mockRejectedValueOnce(new ApiError(500, 'x', '伺服器忙碌'))
    vi.mocked(listCommunities).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 12 })
    vi.mocked(getRecommendedCommunities).mockResolvedValue([])

    const router = makeRouter()
    await router.push('/communities')
    await router.isReady()
    const wrapper = mount(CommunitiesView, {
      global: { plugins: [router] },
    })
    await flushPromises()
    expect(wrapper.text()).toContain('社群列表載入失敗')
    expect(wrapper.text()).toContain('伺服器忙碌')

    const retry = wrapper.findAll('button').find((b) => b.text() === '重試')
    await retry!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('找不到符合條件的社群')
  })

  it('syncs a topic selection into the URL query', async () => {
    vi.mocked(listCommunities).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 12 })
    vi.mocked(getRecommendedCommunities).mockResolvedValue([])

    const router = makeRouter()
    await router.push('/communities')
    await router.isReady()
    const wrapper = mount(CommunitiesView, {
      global: { plugins: [router] },
    })
    await flushPromises()

    const topic = wrapper.findAll('.topic')[0]
    await topic.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.category).toBe('course')
    expect(listCommunities).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: 'course', page: 1 }),
    )
  })
})
