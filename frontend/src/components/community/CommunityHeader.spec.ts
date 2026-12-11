import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CommunityHeader from './CommunityHeader.vue'
import type { CommunityDetail } from '@/api/types'

function makeCommunity(overrides: Partial<CommunityDetail> = {}): CommunityDetail {
  return {
    id: 3,
    name: '初級會計讀書會',
    avatar_url: null,
    category: 'course',
    excerpt: '',
    visibility: 'private',
    member_count: 4,
    max_members: 10,
    tags: [],
    member_preview: [],
    my_role: null,
    my_request_status: null,
    created_at: '2026-12-01T10:00:00',
    description: '',
    goal_text: '',
    creator: { id: 1, username: 'u', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
    invite_code: null,
    has_pending_invite: false,
    ...overrides,
  }
}

describe('CommunityHeader', () => {
  it('shows the request label for a private non-member and emits join', async () => {
    const w = mount(CommunityHeader, {
      props: { community: makeCommunity(), joinState: 'request', busy: false, inviteHint: false },
    })
    expect(w.find('button').text()).toBe('申請加入')
    await w.find('button').trigger('click')
    expect(w.emitted('join')).toHaveLength(1)
  })

  it('disables the button while a request is pending', () => {
    const w = mount(CommunityHeader, {
      props: { community: makeCommunity(), joinState: 'pending', busy: false, inviteHint: false },
    })
    expect(w.find('button').text()).toBe('審核中')
    expect(w.find('button').attributes('disabled')).toBeDefined()
  })

  it('emits leave when a member clicks the joined button', async () => {
    const w = mount(CommunityHeader, {
      props: {
        community: makeCommunity({ my_role: 'member' }),
        joinState: 'member',
        busy: false,
        inviteHint: false,
      },
    })
    expect(w.find('button').text()).toContain('已加入')
    expect(w.find('button').text()).toContain('退出社群')
    expect(w.find('button').attributes('aria-label')).toBe('退出社群')
    await w.find('button').trigger('click')
    expect(w.emitted('leave')).toHaveLength(1)
    expect(w.emitted('join')).toBeUndefined()
  })

  it('owner cannot leave: the joined button is disabled', () => {
    const w = mount(CommunityHeader, {
      props: {
        community: makeCommunity({ my_role: 'owner' }),
        joinState: 'owner',
        busy: false,
        inviteHint: false,
      },
    })
    expect(w.find('button').attributes('disabled')).toBeDefined()
  })

  it('shows the invite hint when asked', () => {
    const w = mount(CommunityHeader, {
      props: { community: makeCommunity(), joinState: 'join', busy: false, inviteHint: true },
    })
    expect(w.text()).toContain('你收到邀請連結')
  })
})
