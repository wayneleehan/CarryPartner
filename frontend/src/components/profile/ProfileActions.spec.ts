import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { ConnectionStatus, Profile } from '@/api/types'
import { saveUser, unsaveUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import { useToastStore } from '@/stores/toast'
import InviteDialog from '@/components/domain/InviteDialog.vue'
import ProfileActions from './ProfileActions.vue'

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
vi.mock('@/api/invitations', () => ({
  sendInvitation: vi.fn(),
}))

function makeProfile(over: Partial<Profile> = {}, status: ConnectionStatus = 'none'): Profile {
  return {
    id: 2,
    username: 'mei',
    nickname: '小美',
    avatar_url: null,
    school: '測試大學',
    department: '資管系',
    grade: '大二',
    bio: '',
    have_tags: [],
    want_tags: [],
    trait_tags: [],
    need_tags: [],
    collab_modes: [],
    time_slots: [],
    match: null,
    is_saved: false,
    connection_status: status,
    tags: [],
    badges: [],
    stats: { connection_count: 0, exchange_count: 0, badge_count: 0 },
    connection: { status, invitation_id: null, connection_id: null, purpose: null },
    is_blocked_by_me: false,
    ...over,
  }
}

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/users/:id', component: page },
      { path: '/messages/:peerId', component: page },
      { path: '/connections', component: page },
      { path: '/me/profile/edit', component: page },
    ],
  })
}

async function mountActions(profile: Profile) {
  const router = makeRouter()
  await router.push('/')
  const wrapper = mount(ProfileActions, {
    props: { profile },
    global: { plugins: [router] },
  })
  return { wrapper, router }
}

function buttonByText(wrapper: ReturnType<typeof mount>, text: string) {
  // 收藏為 icon 鈕，以 aria-label 辨識；其餘以文字
  return wrapper
    .findAll('button')
    .find((b) => b.text() === text || b.attributes('aria-label') === text)
}

describe('ProfileActions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('none 狀態顯示「送出交流邀請」，點擊後開啟 InviteDialog', async () => {
    const { wrapper } = await mountActions(makeProfile({}, 'none'))
    const invite = buttonByText(wrapper, '送出交流邀請')
    expect(invite).toBeTruthy()
    expect(wrapper.findComponent(InviteDialog).props('open')).toBe(false)
    await invite!.trigger('click')
    expect(wrapper.findComponent(InviteDialog).props('open')).toBe(true)
  })

  it('pending_sent 狀態顯示停用的「已送出邀請」', async () => {
    const { wrapper } = await mountActions(makeProfile({}, 'pending_sent'))
    const pending = buttonByText(wrapper, '已送出邀請')
    expect(pending).toBeTruthy()
    expect(pending!.attributes('disabled')).toBeDefined()
    expect(buttonByText(wrapper, '送出交流邀請')).toBeUndefined()
  })

  it('pending_received 狀態連到「回覆邀請」的 connections 分頁', async () => {
    const { wrapper } = await mountActions(makeProfile({}, 'pending_received'))
    const link = wrapper.find('a[href="/connections?tab=received"]')
    expect(link.exists()).toBe(true)
    expect(link.text()).toBe('回覆邀請')
  })

  it('connected 狀態連到私訊', async () => {
    const { wrapper } = await mountActions(makeProfile({}, 'connected'))
    const link = wrapper.find('a[href="/messages/2"]')
    expect(link.exists()).toBe(true)
    expect(link.text()).toBe('私訊')
    expect(buttonByText(wrapper, '送出交流邀請')).toBeUndefined()
  })

  it('看自己時只顯示「編輯 Profile」', async () => {
    const { wrapper } = await mountActions(makeProfile({}, 'self'))
    const edit = wrapper.find('a[href="/me/profile/edit"]')
    expect(edit.text()).toBe('編輯 Profile')
    expect(buttonByText(wrapper, '收藏')).toBeUndefined()
    expect(buttonByText(wrapper, '送出交流邀請')).toBeUndefined()
    expect(wrapper.findComponent(InviteDialog).exists()).toBe(false)
  })

  it('收藏切換會呼叫 saveUser，成功後顯示「已收藏」', async () => {
    vi.mocked(saveUser).mockResolvedValue(undefined)
    const { wrapper } = await mountActions(makeProfile({ is_saved: false }, 'connected'))
    await buttonByText(wrapper, '收藏')!.trigger('click')
    await flushPromises()
    expect(saveUser).toHaveBeenCalledWith(2)
    expect(buttonByText(wrapper, '已收藏')!.attributes('aria-pressed')).toBe('true')
  })

  it('取消收藏失敗時還原狀態並顯示錯誤 toast', async () => {
    vi.mocked(unsaveUser).mockRejectedValue(new ApiError(500, 'server', '伺服器忙碌'))
    const { wrapper } = await mountActions(makeProfile({ is_saved: true }, 'connected'))
    await buttonByText(wrapper, '已收藏')!.trigger('click')
    await flushPromises()
    expect(buttonByText(wrapper, '已收藏')).toBeTruthy()
    const toast = useToastStore()
    expect(toast.items.at(-1)).toMatchObject({ text: '伺服器忙碌', kind: 'error' })
  })

  it('被我封鎖時不顯示邀請、私訊與收藏，改顯示提示', async () => {
    const { wrapper } = await mountActions(makeProfile({ is_blocked_by_me: true }, 'none'))
    expect(wrapper.text()).toContain('你已封鎖這位使用者')
    expect(buttonByText(wrapper, '送出交流邀請')).toBeUndefined()
    expect(buttonByText(wrapper, '收藏')).toBeUndefined()
  })
})
