import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ref } from 'vue'
import AboutTab from './CommunityAboutTab.vue'
import { listAnnouncements } from '@/api/communityContent'
import { CommunityKey } from '@/composables/useCommunityContext'
import type { Announcement, CommunityDetail } from '@/api/types'

vi.mock('@/api/communityContent', () => ({
  listAnnouncements: vi.fn(),
}))

const listAnnouncementsMock = vi.mocked(listAnnouncements)

function makeCommunity(overrides: Partial<CommunityDetail> = {}): CommunityDetail {
  return {
    id: 5,
    name: '英文口說小組',
    avatar_url: null,
    category: 'language',
    excerpt: '',
    visibility: 'private',
    member_count: 4,
    max_members: 10,
    tags: [],
    member_preview: [],
    my_role: null,
    my_request_status: null,
    created_at: '2026-12-01T10:00:00',
    description: '每週練習',
    goal_text: '',
    creator: { id: 1, username: 'u', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
    invite_code: null,
    has_pending_invite: false,
    ...overrides,
  }
}

const pinnedAnnouncement: Announcement = {
  id: 9,
  community_id: 5,
  author: { id: 1, username: 'u', nickname: '小安', avatar_url: null, school: '', department: '', grade: '' },
  title: '本週主題：旅遊對話',
  body: '請準備三句話',
  is_pinned: true,
  created_at: '2026-12-01T10:00:00',
  updated_at: '2026-12-01T10:00:00',
}

describe('CommunityAboutTab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setActivePinia(createPinia())
  })

  it('reloads pinned announcements when the viewer becomes a member', async () => {
    listAnnouncementsMock.mockResolvedValue([pinnedAnnouncement])
    const community = ref<CommunityDetail | null>(makeCommunity())
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { render: () => null } },
        {
          path: '/communities/:id/announcements',
          name: 'community-announcements',
          component: { render: () => null },
        },
      ],
    })
    await router.push('/')
    await router.isReady()

    const w = mount(AboutTab, {
      global: {
        plugins: [router],
        provide: { [CommunityKey as symbol]: { community, reload: async () => {} } },
      },
    })
    await flushPromises()

    // 私密非成員：不載入公告，只顯示簡介
    expect(listAnnouncementsMock).not.toHaveBeenCalled()
    expect(w.text()).toContain('加入社群後才能查看公告')

    // 加入後 my_role 變成 member，公告應該重新載入並顯示
    community.value = makeCommunity({ my_role: 'member' })
    await flushPromises()

    expect(listAnnouncementsMock).toHaveBeenCalledTimes(1)
    expect(listAnnouncementsMock).toHaveBeenCalledWith(5)
    expect(w.text()).toContain('本週主題：旅遊對話')
  })
})
