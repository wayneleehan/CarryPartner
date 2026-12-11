// Supabase 契約測試（backend plan T12 Step 1）：10＋2 個 <domain>Supabase 物件實作 contracts.ts 的全部方法、
// 沒有多餘方法，也沒有 notImplemented 占位。（mock 端的同類檢查在 mock/contract.spec.ts。）
import { describe, expect, it } from 'vitest'
import { notImplemented } from '../mock/notImplemented'
import { adminSupabase } from './admin'
import { authSupabase } from './auth'
import { calendarSupabase } from './calendar'
import { communitiesSupabase } from './communities'
import { communityContentSupabase } from './communityContent'
import { discoverSupabase } from './discover'
import { eventsSupabase } from './events'
import { invitationsSupabase } from './invitations'
import { messagesSupabase } from './messages'
import { postsSupabase } from './posts'
import { pushSupabase } from './push'
import { profileSupabase } from './profile'
import { uploadsSupabase } from './uploads'
import { usersSupabase } from './users'

type Impl = Record<string, unknown>

const DOMAINS: { name: string; impl: Impl; methods: readonly string[] }[] = [
  { name: 'auth', impl: authSupabase as unknown as Impl, methods: ['register', 'login', 'logout', 'fetchMe', 'changePassword', 'deleteAccount'] },
  { name: 'profile', impl: profileSupabase as unknown as Impl, methods: ['updateProfile', 'listMyTags', 'addMyTag', 'updateMyTag', 'deleteMyTag', 'searchTags'] },
  {
    name: 'users',
    impl: usersSupabase as unknown as Impl,
    methods: [
      'getProfile', 'saveUser', 'unsaveUser', 'listSavedUsers', 'blockUser', 'unblockUser',
      'listBlocks', 'reportUser', 'giveBadge', 'withdrawBadge', 'listMyBadges', 'hideMyBadge',
      'restoreMyBadge',
    ],
  },
  { name: 'discover', impl: discoverSupabase as unknown as Impl, methods: ['getRecommendations', 'searchPeople', 'searchAll', 'getTopicStats', 'getPublicPeers'] },
  {
    name: 'invitations',
    impl: invitationsSupabase as unknown as Impl,
    methods: ['sendInvitation', 'listInvitations', 'acceptInvitation', 'declineInvitation', 'cancelInvitation', 'listConnections', 'removeConnection'],
  },
  { name: 'messages', impl: messagesSupabase as unknown as Impl, methods: ['listConversations', 'listMessages', 'sendMessage', 'markRead', 'getUnreadCount'] },
  {
    name: 'posts',
    impl: postsSupabase as unknown as Impl,
    methods: [
      'listPosts', 'getPost', 'createPost', 'updatePost', 'updatePostStatus', 'deletePost',
      'likePost', 'unlikePost', 'savePost', 'unsavePost', 'listComments', 'addComment',
      'deleteComment', 'listSavedPosts',
    ],
  },
  {
    name: 'communities',
    impl: communitiesSupabase as unknown as Impl,
    methods: [
      'listCommunities', 'getRecommendedCommunities', 'createCommunity', 'getCommunity',
      'updateCommunity', 'deleteCommunity', 'joinCommunity', 'leaveCommunity', 'listMembers',
      'updateMemberRole', 'removeMember', 'listJoinRequests', 'approveJoinRequest',
      'rejectJoinRequest', 'inviteMember', 'regenerateInviteCode', 'listMyCommunityInvites',
      'acceptCommunityInvite', 'declineCommunityInvite',
    ],
  },
  {
    name: 'communityContent',
    impl: communityContentSupabase as unknown as Impl,
    methods: [
      'listAnnouncements', 'createAnnouncement', 'updateAnnouncement', 'deleteAnnouncement',
      'listCommunityMessages', 'sendCommunityMessage', 'listGoals', 'createGoal', 'updateGoal',
      'deleteGoal', 'addGoalItem', 'deleteGoalItem', 'completeGoalItem', 'uncompleteGoalItem',
    ],
  },
  { name: 'events', impl: eventsSupabase as unknown as Impl, methods: ['listEvents', 'getEvent', 'createEvent', 'updateEvent', 'cancelEvent', 'rsvpEvent', 'cancelRsvp'] },
  {
    name: 'calendar',
    impl: calendarSupabase as unknown as Impl,
    methods: [
      'getCalendar', 'checkConflicts', 'createCalendarEntry', 'updateCalendarEntry',
      'deleteCalendarEntry', 'listExchanges', 'createExchange', 'deleteExchange', 'getCounters',
    ],
  },
  { name: 'push', impl: pushSupabase as unknown as Impl, methods: ['savePushSubscription', 'deletePushSubscription', 'getPushStatus'] },
  { name: 'admin', impl: adminSupabase as unknown as Impl, methods: ['listReports', 'resolveReport', 'setUserActive'] },
  { name: 'uploads', impl: uploadsSupabase as unknown as Impl, methods: ['uploadImage'] },
]

describe('Supabase adapter 的契約完整性', () => {
  it('共 14 個領域', () => {
    expect(DOMAINS.map((d) => d.name).sort()).toEqual(
      ['admin', 'auth', 'calendar', 'communities', 'communityContent', 'discover', 'events', 'invitations', 'messages', 'posts', 'profile', 'push', 'uploads', 'users'],
    )
  })

  for (const d of DOMAINS) {
    describe(d.name, () => {
      it('實作介面的每個方法，且沒有多餘的方法', () => {
        expect(Object.keys(d.impl).sort()).toEqual([...d.methods].sort())
      })
      it('每個方法都是函式，且不是 notImplemented 占位', () => {
        for (const m of d.methods) {
          expect(typeof d.impl[m], `${d.name}.${m}`).toBe('function')
          expect(d.impl[m], `${d.name}.${m} 仍是 notImplemented`).not.toBe(notImplemented)
        }
      })
    })
  }
})
