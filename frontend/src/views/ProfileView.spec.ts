import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Profile } from '@/api/types'
import { getProfile } from '@/api/users'
import { ApiError } from '@/api/errors'
import ProfileView from './ProfileView.vue'

vi.mock('@/api/users', () => ({
  getProfile: vi.fn(),
  saveUser: vi.fn(),
  unsaveUser: vi.fn(),
  listSavedUsers: vi.fn(),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
  listBlocks: vi.fn(),
  reportUser: vi.fn(),
  giveBadge: vi.fn(),
  withdrawBadge: vi.fn(),
  listMyBadges: vi.fn(),
  hideMyBadge: vi.fn(),
  restoreMyBadge: vi.fn(),
}))
vi.mock('@/api/invitations', () => ({ sendInvitation: vi.fn() }))
vi.mock('@/api/posts', () => ({ listPosts: vi.fn() }))
vi.mock('@/api/communities', () => ({ listCommunities: vi.fn() }))

function makeProfile(over: Partial<Profile> = {}): Profile {
  return {
    id: 2,
    username: 'mei',
    nickname: '小美',
    avatar_url: null,
    school: '測試大學',
    department: '資管系',
    grade: '大二',
    bio: '期末一起衝刺',
    have_tags: [],
    want_tags: [],
    trait_tags: [{ id: 9, name: '耐心', category: 'trait' }],
    need_tags: [],
    collab_modes: [],
    time_slots: [],
    match: null,
    is_saved: false,
    connection_status: 'none',
    tags: [],
    badges: [],
    stats: { connection_count: 4, exchange_count: 2, badge_count: 1 },
    connection: { status: 'none', invitation_id: null, connection_id: null, purpose: null },
    is_blocked_by_me: false,
    ...over,
  }
}

async function mountView(id = '2') {
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/users/:id', name: 'user-profile', component: ProfileView },
      { path: '/match', component: page },
      { path: '/me/profile/edit', component: page },
    ],
  })
  await router.push(`/users/${id}`)
  await router.isReady()
  const wrapper = mount(ProfileView, {
    global: { plugins: [router] },
  })
  await flushPromises()
  return { wrapper, router }
}

describe('ProfileView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('載入後顯示暱稱、自介、特質與操作按鈕', async () => {
    vi.mocked(getProfile).mockResolvedValue(makeProfile())
    const { wrapper } = await mountView('2')
    expect(getProfile).toHaveBeenCalledWith(2)
    expect(wrapper.find('h1').text()).toBe('小美')
    expect(wrapper.text()).toContain('期末一起衝刺')
    expect(wrapper.text()).toContain('耐心')
    expect(wrapper.text()).toContain('送出交流邀請')
  })

  it('看自己時操作列改為「編輯 Profile」', async () => {
    vi.mocked(getProfile).mockResolvedValue(
      makeProfile({ connection: { status: 'self', invitation_id: null, connection_id: null, purpose: null } }),
    )
    const { wrapper } = await mountView('2')
    expect(wrapper.find('a[href="/me/profile/edit"]').text()).toBe('編輯 Profile')
  })

  it('找不到使用者（404）時顯示「找不到這位同學」', async () => {
    vi.mocked(getProfile).mockRejectedValue(new ApiError(404, 'user_not_found', '找不到使用者'))
    const { wrapper } = await mountView('99')
    expect(wrapper.text()).toContain('找不到這位同學')
    expect(wrapper.find('a[href="/match"]').exists()).toBe(true)
  })

  it('一般錯誤顯示錯誤訊息，按重新載入會再次請求', async () => {
    vi.mocked(getProfile)
      .mockRejectedValueOnce(new ApiError(500, 'server', '伺服器忙碌'))
      .mockResolvedValueOnce(makeProfile())
    const { wrapper } = await mountView('2')
    expect(wrapper.text()).toContain('伺服器忙碌')

    const retry = wrapper.findAll('button').find((b) => b.text() === '重新載入')
    await retry!.trigger('click')
    await flushPromises()
    expect(getProfile).toHaveBeenCalledTimes(2)
    expect(wrapper.find('h1').text()).toBe('小美')
  })

  it('非數字的 id 直接顯示找不到，不呼叫 API', async () => {
    const { wrapper } = await mountView('abc')
    expect(getProfile).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('找不到這位同學')
  })
})
