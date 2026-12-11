import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h } from 'vue'
import CommunityView from './CommunityView.vue'
import { getCommunity, joinCommunity } from '@/api/communities'
import type { CommunityDetail } from '@/api/types'

vi.mock('@/api/communities', () => ({
  getCommunity: vi.fn(),
  joinCommunity: vi.fn(),
  leaveCommunity: vi.fn(),
}))

const getCommunityMock = vi.mocked(getCommunity)
const joinCommunityMock = vi.mocked(joinCommunity)

const Stub = defineComponent({ render: () => h('div', 'child') })

function makeCommunity(overrides: Partial<CommunityDetail> = {}): CommunityDetail {
  return {
    id: 7,
    name: '期中衝刺小組',
    avatar_url: null,
    category: 'course',
    excerpt: '',
    visibility: 'private',
    member_count: 3,
    max_members: 10,
    tags: [],
    member_preview: [],
    my_role: null,
    my_request_status: null,
    created_at: '2026-12-01T10:00:00',
    description: '一起準備期中考',
    goal_text: '',
    creator: { id: 1, username: 'u', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
    invite_code: null,
    has_pending_invite: false,
    ...overrides,
  }
}

async function mountAt(path: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/communities', name: 'communities', component: Stub },
      {
        path: '/communities/:id',
        component: CommunityView,
        children: [
          { path: '', name: 'community-about', component: Stub },
          { path: 'discussion', name: 'community-discussion', component: Stub },
          { path: 'members', name: 'community-members', component: Stub },
          { path: 'manage', name: 'community-manage', component: Stub },
          { path: 'announcements', name: 'community-announcements', component: Stub },
          { path: 'goals', name: 'community-goals', component: Stub },
          { path: 'events', name: 'community-events', component: Stub },
        ],
      },
    ],
  })
  const app = defineComponent({ render: () => h(RouterView) })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(app, { global: { plugins: [router, pinia] } })
  await flushPromises()
  return { wrapper, router }
}

describe('CommunityView', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  it('private non-member sees only the 簡介 tab and a request button', async () => {
    getCommunityMock.mockResolvedValue(makeCommunity())
    const { wrapper } = await mountAt('/communities/7')

    expect(wrapper.text()).toContain('期中衝刺小組')
    expect(wrapper.findAll('.tabs__tab').map((t) => t.text())).toEqual(['簡介'])
    expect(wrapper.text()).toContain('申請加入')
  })

  it('private request opens the dialog and sends the message', async () => {
    getCommunityMock.mockResolvedValue(makeCommunity())
    joinCommunityMock.mockResolvedValue({
      status: 'pending',
      community: makeCommunity({ my_request_status: 'pending' }),
    })
    const { wrapper } = await mountAt('/communities/7')

    const requestButton = wrapper.findAll('button').find((b) => b.text() === '申請加入')
    expect(requestButton).toBeDefined()
    await requestButton!.trigger('click')
    await flushPromises()

    const textarea = document.body.querySelector('textarea')
    expect(textarea).not.toBeNull()
    textarea!.value = '  我想一起準備期中考  '
    textarea!.dispatchEvent(new Event('input'))
    await flushPromises()

    const submit = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === '送出申請',
    )
    submit!.click()
    await flushPromises()

    expect(joinCommunityMock).toHaveBeenCalledWith(7, { message: '我想一起準備期中考' })
  })

  it('public community joins directly without a dialog', async () => {
    getCommunityMock.mockResolvedValue(makeCommunity({ visibility: 'public' }))
    joinCommunityMock.mockResolvedValue({
      status: 'joined',
      community: makeCommunity({ visibility: 'public', my_role: 'member' }),
    })
    const { wrapper } = await mountAt('/communities/7')

    const joinButton = wrapper.findAll('button').find((b) => b.text() === '加入社群')
    await joinButton!.trigger('click')
    await flushPromises()

    expect(joinCommunityMock).toHaveBeenCalledWith(7, {})
    expect(document.body.querySelector('textarea')).toBeNull()
  })

  it('invite code in the URL is sent with the join request', async () => {
    getCommunityMock.mockResolvedValue(makeCommunity({ visibility: 'private' }))
    joinCommunityMock.mockResolvedValue({
      status: 'joined',
      community: makeCommunity({ my_role: 'member' }),
    })
    const { wrapper } = await mountAt('/communities/7?code=abc123')

    expect(wrapper.text()).toContain('你收到邀請連結')
    const joinButton = wrapper.findAll('button').find((b) => b.text() === '加入社群')
    expect(joinButton).toBeDefined()
    await joinButton!.trigger('click')
    await flushPromises()

    expect(joinCommunityMock).toHaveBeenCalledWith(7, { invite_code: 'abc123' })
    expect(document.body.querySelector('textarea')).toBeNull()
  })

  it('full community shows 已額滿 even when an invite is pending', async () => {
    getCommunityMock.mockResolvedValue(
      makeCommunity({ member_count: 10, max_members: 10, has_pending_invite: true }),
    )
    const { wrapper } = await mountAt('/communities/7')

    const buttons = wrapper.findAll('button').map((b) => b.text())
    expect(buttons).toContain('已額滿')
    expect(buttons).not.toContain('接受邀請')
  })

  it('admin sees the 管理 tab, a plain member does not', async () => {
    getCommunityMock.mockResolvedValueOnce(makeCommunity({ my_role: 'admin' }))
    const admin = await mountAt('/communities/7')
    expect(admin.wrapper.findAll('.tabs__tab').map((t) => t.text())).toContain('管理')
    admin.wrapper.unmount()

    getCommunityMock.mockResolvedValueOnce(makeCommunity({ my_role: 'member' }))
    const member = await mountAt('/communities/7')
    expect(member.wrapper.findAll('.tabs__tab').map((t) => t.text())).not.toContain('管理')
  })
})
