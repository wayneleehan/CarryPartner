import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { CommunitySummary, PostSummary, Profile } from '@/api/types'
import { listCommunities } from '@/api/communities'
import { listPosts } from '@/api/posts'
import { ApiError } from '@/api/errors'
import ProfileTabs from './ProfileTabs.vue'

vi.mock('@/api/posts', () => ({
  listPosts: vi.fn(),
}))
vi.mock('@/api/communities', () => ({
  listCommunities: vi.fn(),
}))

const user = {
  id: 2,
  username: 'mei',
  nickname: '小美',
  avatar_url: null,
  school: '測試大學',
  department: '資管系',
  grade: '大二' as const,
}

function makePost(id: number, title: string): PostSummary {
  return {
    id,
    author: user,
    category: 'course',
    subcategory: '',
    title,
    excerpt: '',
    need_type: null,
    mode: 'any',
    time_slots: [],
    headcount: null,
    recruit_status: null,
    image_url: null,
    tags: [],
    like_count: 0,
    comment_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    created_at: '2026-12-01T10:00:00',
  }
}

function makeCommunity(id: number, name: string): CommunitySummary {
  return {
    id,
    name,
    avatar_url: null,
    category: 'course',
    excerpt: '',
    visibility: 'public',
    member_count: 3,
    max_members: 30,
    tags: [],
    member_preview: [],
    my_role: null,
    my_request_status: null,
    created_at: '2026-12-01T10:00:00',
  }
}

function makeProfile(over: Partial<Profile> = {}): Profile {
  return {
    ...user,
    bio: '',
    have_tags: [],
    want_tags: [],
    trait_tags: [],
    need_tags: [],
    collab_modes: ['online'],
    time_slots: ['weekend_day'],
    match: null,
    is_saved: false,
    connection_status: 'connected',
    tags: [
      { id: 1, tag: { id: 10, name: 'Python', category: 'skill' }, kind: 'have', note: '資料分析' },
      { id: 2, tag: { id: 11, name: '微積分', category: 'course' }, kind: 'have', note: '' },
      { id: 3, tag: { id: 12, name: '日文', category: 'language' }, kind: 'want', note: '' },
      { id: 4, tag: { id: 13, name: '期末報告', category: 'need' }, kind: 'want', note: '' },
    ],
    badges: [],
    stats: { connection_count: 1, exchange_count: 0, badge_count: 0 },
    connection: { status: 'connected', invitation_id: null, connection_id: 5, purpose: 'course' },
    is_blocked_by_me: false,
    ...over,
  }
}

async function mountTabs(tab?: string) {
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/users/:id', name: 'user-profile', component: page },
      { path: '/messages/:peerId', component: page },
      { path: '/forum/:id', component: page },
      { path: '/communities/:id', component: page },
    ],
  })
  await router.push(tab ? `/users/2?tab=${tab}` : '/users/2')
  const wrapper = mount(ProfileTabs, {
    props: { profile: makeProfile() },
    global: { plugins: [router] },
  })
  await flushPromises()
  return { wrapper, router }
}

function tabButton(wrapper: ReturnType<typeof mount>, label: string) {
  return wrapper.findAll('[role="tab"]').find((t) => t.text() === label)
}

describe('ProfileTabs', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.mocked(listPosts).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 30 })
    vi.mocked(listCommunities).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 30 })
  })

  it('預設顯示「會的」，依類別分區；不打貼文或社群 API', async () => {
    const { wrapper } = await mountTabs()
    expect(wrapper.text()).toContain('Python')
    expect(wrapper.text()).toContain('資料分析')
    expect(wrapper.text()).toContain('微積分')
    expect(listPosts).not.toHaveBeenCalled()
    expect(listCommunities).not.toHaveBeenCalled()
  })

  it('「想學的」顯示想學 chips、需求標籤、合作方式與時段', async () => {
    const { wrapper, router } = await mountTabs()
    await tabButton(wrapper, '想學的')!.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query.tab).toBe('want')
    expect(wrapper.text()).toContain('日文')
    expect(wrapper.text()).toContain('期末報告')
    expect(wrapper.text()).toContain('線上交流')
    expect(wrapper.text()).toContain('週末白天')
  })

  it('URL 的 tab=posts 會載入該使用者的貼文', async () => {
    vi.mocked(listPosts).mockResolvedValue({
      items: [makePost(7, '一起複習經濟學')],
      total: 1,
      page: 1,
      page_size: 30,
    })
    const { wrapper } = await mountTabs('posts')
    expect(listPosts).toHaveBeenCalledWith({ author_id: 2, page_size: 30 })
    expect(wrapper.text()).toContain('一起複習經濟學')
  })

  it('切換分頁不重新載入：貼文與社群各只打一次 API', async () => {
    vi.mocked(listCommunities).mockResolvedValue({
      items: [makeCommunity(3, '期末衝刺社')],
      total: 1,
      page: 1,
      page_size: 30,
    })
    const { wrapper } = await mountTabs('posts')
    await tabButton(wrapper, '社群')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('期末衝刺社')

    await tabButton(wrapper, '貼文')!.trigger('click')
    await tabButton(wrapper, '社群')!.trigger('click')
    await flushPromises()
    expect(listPosts).toHaveBeenCalledTimes(1)
    expect(listCommunities).toHaveBeenCalledTimes(1)
    expect(listCommunities).toHaveBeenCalledWith({ member_id: 2, page_size: 30 })
  })

  it('貼文為空時顯示空狀態', async () => {
    const { wrapper } = await mountTabs('posts')
    expect(wrapper.text()).toContain('還沒有發布貼文')
  })

  it('貼文載入失敗時顯示錯誤，按重新載入會再次請求', async () => {
    vi.mocked(listPosts)
      .mockRejectedValueOnce(new ApiError(500, 'server', '伺服器忙碌'))
      .mockResolvedValueOnce({ items: [makePost(8, '重新載入後的貼文')], total: 1, page: 1, page_size: 30 })
    const { wrapper } = await mountTabs('posts')
    expect(wrapper.text()).toContain('伺服器忙碌')

    const retry = wrapper.findAll('button').find((b) => b.text() === '重新載入')
    await retry!.trigger('click')
    await flushPromises()
    expect(listPosts).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('重新載入後的貼文')
  })
})
