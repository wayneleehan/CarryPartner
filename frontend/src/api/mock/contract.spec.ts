// Mock 契約測試（spec §12.9.2、§14.2；plan F43）。
// 1. 12 個 <domain>Mock 物件實作 contracts.ts 介面的全部方法，且沒有多餘的方法。
// 2. 沒有任何方法仍是 notImplemented 占位。
// 3. VITE_USE_MOCK 為 true 時，切換檔匯出的函式就是 mock 實作；為 false 時則是 http 實作。
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notImplemented } from './notImplemented'
import { authMock } from './handlers/auth'
import { profileMock } from './handlers/profile'
import { usersMock } from './handlers/users'
import { discoverMock } from './handlers/discover'
import { invitationsMock } from './handlers/invitations'
import { messagesMock } from './handlers/messages'
import { postsMock } from './handlers/posts'
import { communitiesMock } from './handlers/communities'
import { communityContentMock } from './handlers/communityContent'
import { eventsMock } from './handlers/events'
import { calendarMock } from './handlers/calendar'
import { uploadsMock } from './handlers/uploads'
import { adminMock } from './handlers/admin'
import { pushMock } from './handlers/push'

type Impl = Record<string, unknown>

/** 動態 import 的模組命名空間只用於以字串鍵取值，這裡統一轉成可索引的形狀。 */
function asImpl<T>(p: Promise<T>): Promise<Record<string, Impl>> {
  return p as unknown as Promise<Record<string, Impl>>
}

interface Domain {
  name: string
  /** 介面方法名稱（contracts.ts 的 interface 成員，與切換檔 export 一致）。 */
  methods: readonly string[]
  /** 靜態 import 的 mock 物件（形狀檢查）。 */
  mock: Impl
  /** 切換檔（src/api/<domain>.ts）；每次呼叫都會在 resetModules 後重新載入。 */
  switchFile: () => Promise<Impl>
  /** 對應的 handler 模組；必須與切換檔在同一次 resetModules 後載入。 */
  handlerFile: () => Promise<Record<string, Impl>>
  /** handler 模組中匯出的物件名稱，例如 postsMock。 */
  handlerExport: string
}

const DOMAINS: Domain[] = [
  {
    name: 'auth',
    methods: ['register', 'login', 'logout', 'fetchMe', 'changePassword', 'deleteAccount'],
    mock: authMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/auth')),
    handlerFile: () => asImpl(import('./handlers/auth')),
    handlerExport: 'authMock',
  },
  {
    name: 'profile',
    methods: ['updateProfile', 'listMyTags', 'addMyTag', 'updateMyTag', 'deleteMyTag', 'searchTags'],
    mock: profileMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/profile')),
    handlerFile: () => asImpl(import('./handlers/profile')),
    handlerExport: 'profileMock',
  },
  {
    name: 'users',
    methods: [
      'getProfile', 'saveUser', 'unsaveUser', 'listSavedUsers', 'blockUser', 'unblockUser',
      'listBlocks', 'reportUser', 'giveBadge', 'withdrawBadge', 'listMyBadges', 'hideMyBadge',
      'restoreMyBadge',
    ],
    mock: usersMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/users')),
    handlerFile: () => asImpl(import('./handlers/users')),
    handlerExport: 'usersMock',
  },
  {
    name: 'discover',
    methods: ['getRecommendations', 'searchPeople', 'searchAll', 'getTopicStats', 'getPublicPeers'],
    mock: discoverMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/discover')),
    handlerFile: () => asImpl(import('./handlers/discover')),
    handlerExport: 'discoverMock',
  },
  {
    name: 'invitations',
    methods: [
      'sendInvitation', 'listInvitations', 'acceptInvitation', 'declineInvitation',
      'cancelInvitation', 'listConnections', 'removeConnection',
    ],
    mock: invitationsMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/invitations')),
    handlerFile: () => asImpl(import('./handlers/invitations')),
    handlerExport: 'invitationsMock',
  },
  {
    name: 'messages',
    methods: ['listConversations', 'listMessages', 'sendMessage', 'markRead', 'getUnreadCount'],
    mock: messagesMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/messages')),
    handlerFile: () => asImpl(import('./handlers/messages')),
    handlerExport: 'messagesMock',
  },
  {
    name: 'posts',
    methods: [
      'listPosts', 'getPost', 'createPost', 'updatePost', 'updatePostStatus', 'deletePost',
      'likePost', 'unlikePost', 'savePost', 'unsavePost', 'listComments', 'addComment',
      'deleteComment', 'listSavedPosts',
    ],
    mock: postsMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/posts')),
    handlerFile: () => asImpl(import('./handlers/posts')),
    handlerExport: 'postsMock',
  },
  {
    name: 'communities',
    methods: [
      'listCommunities', 'getRecommendedCommunities', 'createCommunity', 'getCommunity',
      'updateCommunity', 'deleteCommunity', 'joinCommunity', 'leaveCommunity', 'listMembers',
      'updateMemberRole', 'removeMember', 'listJoinRequests', 'approveJoinRequest',
      'rejectJoinRequest', 'inviteMember', 'regenerateInviteCode', 'listMyCommunityInvites',
      'acceptCommunityInvite', 'declineCommunityInvite',
    ],
    mock: communitiesMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/communities')),
    handlerFile: () => asImpl(import('./handlers/communities')),
    handlerExport: 'communitiesMock',
  },
  {
    name: 'communityContent',
    methods: [
      'listAnnouncements', 'createAnnouncement', 'updateAnnouncement', 'deleteAnnouncement',
      'listCommunityMessages', 'sendCommunityMessage', 'listGoals', 'createGoal', 'updateGoal',
      'deleteGoal', 'addGoalItem', 'deleteGoalItem', 'completeGoalItem', 'uncompleteGoalItem',
    ],
    mock: communityContentMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/communityContent')),
    handlerFile: () => asImpl(import('./handlers/communityContent')),
    handlerExport: 'communityContentMock',
  },
  {
    name: 'events',
    methods: ['listEvents', 'getEvent', 'createEvent', 'updateEvent', 'cancelEvent', 'rsvpEvent', 'cancelRsvp'],
    mock: eventsMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/events')),
    handlerFile: () => asImpl(import('./handlers/events')),
    handlerExport: 'eventsMock',
  },
  {
    name: 'calendar',
    methods: [
      'getCalendar', 'checkConflicts', 'createCalendarEntry', 'updateCalendarEntry',
      'deleteCalendarEntry', 'listExchanges', 'createExchange', 'deleteExchange', 'getCounters',
    ],
    mock: calendarMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/calendar')),
    handlerFile: () => asImpl(import('./handlers/calendar')),
    handlerExport: 'calendarMock',
  },
  {
    name: 'admin',
    methods: ['listReports', 'resolveReport', 'setUserActive'],
    mock: adminMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/admin')),
    handlerFile: () => asImpl(import('./handlers/admin')),
    handlerExport: 'adminMock',
  },
  {
    name: 'push',
    methods: ['savePushSubscription', 'deletePushSubscription', 'getPushStatus'],
    mock: pushMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/push')),
    handlerFile: () => asImpl(import('./handlers/push')),
    handlerExport: 'pushMock',
  },
  {
    name: 'uploads',
    methods: ['uploadImage'],
    mock: uploadsMock as unknown as Impl,
    switchFile: () => asImpl(import('@/api/uploads')),
    handlerFile: () => asImpl(import('./handlers/uploads')),
    handlerExport: 'uploadsMock',
  },
]

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('mock handler 物件的契約完整性（spec §12.9.2）', () => {
  it('共 14 個領域，對應 14 個 handler 檔', () => {
    expect(DOMAINS.map((d) => d.name).sort()).toEqual(
      ['admin', 'auth', 'calendar', 'communities', 'communityContent', 'discover', 'events', 'invitations', 'messages', 'posts', 'profile', 'push', 'uploads', 'users'],
    )
  })

  for (const d of DOMAINS) {
    describe(d.name, () => {
      it('實作介面的每個方法，且沒有多餘的方法', () => {
        expect(Object.keys(d.mock).sort()).toEqual([...d.methods].sort())
      })

      it('每個方法都是函式，且不是 notImplemented 占位', () => {
        for (const m of d.methods) {
          const fn = d.mock[m]
          expect(typeof fn, `${d.name}.${m}`).toBe('function')
          expect(fn, `${d.name}.${m} 仍是 notImplemented`).not.toBe(notImplemented)
        }
      })
    })
  }
})

describe('切換檔與 mode（spec §12.9.1、§12.9.2）', () => {
  for (const d of DOMAINS) {
    it(`${d.name}：VITE_USE_MOCK=true 時匯出的函式與 mock 實作是同一個`, async () => {
      vi.stubEnv('VITE_USE_MOCK', 'true')
      vi.resetModules()
      const sw = await d.switchFile()
      const handlers = await d.handlerFile()
      const mock = handlers[d.handlerExport] as Impl
      for (const m of d.methods) {
        expect(sw[m], `${d.name}.${m}`).toBe(mock[m])
      }
    })

    it(`${d.name}：VITE_USE_MOCK=false 時匯出的函式是 http 實作（不是 mock）`, async () => {
      vi.stubEnv('VITE_USE_MOCK', 'false')
      vi.resetModules()
      const sw = await d.switchFile()
      const handlers = await d.handlerFile()
      const mock = handlers[d.handlerExport] as Impl
      for (const m of d.methods) {
        expect(typeof sw[m], `${d.name}.${m}`).toBe('function')
        expect(sw[m], `${d.name}.${m}`).not.toBe(mock[m])
      }
    })
  }
})
