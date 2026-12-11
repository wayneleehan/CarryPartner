import { createRouter, createWebHistory, type RouteLocationNormalized } from 'vue-router'
import { installGuards } from './guards'

declare module 'vue-router' {
  interface RouteMeta {
    auth?: boolean
    /** 只有管理員可進入；其他人導回 /match */
    admin?: boolean
    guest?: boolean
    title?: string
    /** 沉浸式頁面（配對）：不顯示 footer、不套頁面內距 */
    immersive?: boolean
    /** 手機時隱藏底部 tab pill（聊天頁） */
    hideTabBar?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'landing',
      component: () => import('@/views/LandingView.vue'),
      meta: { guest: true, title: '首頁' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { guest: true, title: '登入' },
    },
    // 已移除站內註冊／忘記密碼：舊網址導回登入頁
    { path: '/register', redirect: '/login' },
    { path: '/forgot-password', redirect: '/login' },
    {
      path: '/match',
      name: 'match',
      component: () => import('@/views/MatchView.vue'),
      meta: { auth: true, title: '配對', immersive: true },
    },
    // 舊的探索頁已由滑動配對取代；保留網址相容
    { path: '/explore', redirect: '/match' },
    {
      path: '/search',
      name: 'search',
      component: () => import('@/views/SearchView.vue'),
      meta: { auth: true, title: '搜尋' },
    },
    {
      path: '/people',
      name: 'people',
      component: () => import('@/views/PeopleView.vue'),
      meta: { auth: true, title: '人物' },
    },
    {
      path: '/users/:id',
      name: 'user-profile',
      component: () => import('@/views/ProfileView.vue'),
      meta: { auth: true, title: '個人檔案' },
    },
    {
      path: '/me/profile/edit',
      name: 'profile-edit',
      component: () => import('@/views/ProfileEditView.vue'),
      meta: { auth: true, title: '編輯 Profile' },
    },
    {
      path: '/connections',
      name: 'connections',
      component: () => import('@/views/ConnectionsView.vue'),
      meta: { auth: true, title: '我的連結' },
    },
    {
      path: '/messages',
      name: 'messages',
      component: () => import('@/views/MessagesView.vue'),
      meta: { auth: true, title: '私訊' },
    },
    {
      path: '/messages/:peerId',
      name: 'chat',
      component: () => import('@/views/MessagesView.vue'),
      meta: { auth: true, title: '私訊', hideTabBar: true },
    },
    {
      path: '/forum',
      name: 'forum',
      component: () => import('@/views/ForumView.vue'),
      meta: { auth: true, title: '論壇' },
    },
    {
      path: '/forum/new',
      name: 'post-new',
      component: () => import('@/views/PostEditorView.vue'),
      meta: { auth: true, title: '發布貼文' },
    },
    {
      path: '/forum/:id',
      name: 'post-detail',
      component: () => import('@/views/PostDetailView.vue'),
      meta: { auth: true, title: '貼文' },
    },
    {
      path: '/forum/:id/edit',
      name: 'post-edit',
      component: () => import('@/views/PostEditorView.vue'),
      meta: { auth: true, title: '編輯貼文' },
    },
    {
      path: '/communities',
      name: 'communities',
      component: () => import('@/views/CommunitiesView.vue'),
      meta: { auth: true, title: '社群' },
    },
    {
      path: '/communities/new',
      name: 'community-new',
      component: () => import('@/views/CommunityEditorView.vue'),
      meta: { auth: true, title: '建立社群' },
    },
    {
      path: '/communities/:id',
      name: 'community',
      component: () => import('@/views/CommunityView.vue'),
      meta: { auth: true, title: '社群' },
      children: [
        {
          path: '',
          name: 'community-about',
          component: () => import('@/views/community/CommunityAboutTab.vue'),
          meta: { auth: true, title: '社群簡介' },
        },
        {
          path: 'discussion',
          name: 'community-discussion',
          component: () => import('@/views/community/CommunityDiscussionTab.vue'),
          meta: { auth: true, title: '社群討論' },
        },
        {
          path: 'announcements',
          name: 'community-announcements',
          component: () => import('@/views/community/CommunityAnnouncementsTab.vue'),
          meta: { auth: true, title: '社群公告' },
        },
        {
          path: 'goals',
          name: 'community-goals',
          component: () => import('@/views/community/CommunityGoalsTab.vue'),
          meta: { auth: true, title: '社群目標' },
        },
        {
          path: 'events',
          name: 'community-events',
          component: () => import('@/views/community/CommunityEventsTab.vue'),
          meta: { auth: true, title: '社群活動' },
        },
        {
          path: 'members',
          name: 'community-members',
          component: () => import('@/views/community/CommunityMembersTab.vue'),
          meta: { auth: true, title: '社群成員' },
        },
        {
          path: 'manage',
          name: 'community-manage',
          component: () => import('@/views/community/CommunityManageTab.vue'),
          meta: { auth: true, title: '社群管理' },
        },
      ],
    },
    {
      path: '/communities/:id/edit',
      name: 'community-edit',
      component: () => import('@/views/CommunityEditorView.vue'),
      meta: { auth: true, title: '編輯社群' },
    },
    {
      path: '/events',
      name: 'events',
      component: () => import('@/views/EventsView.vue'),
      meta: { auth: true, title: '活動' },
    },
    {
      path: '/events/new',
      name: 'event-new',
      component: () => import('@/views/EventEditorView.vue'),
      meta: { auth: true, title: '建立活動' },
    },
    {
      path: '/events/:id',
      name: 'event-detail',
      component: () => import('@/views/EventDetailView.vue'),
      meta: { auth: true, title: '活動' },
    },
    {
      path: '/events/:id/edit',
      name: 'event-edit',
      component: () => import('@/views/EventEditorView.vue'),
      meta: { auth: true, title: '編輯活動' },
    },
    {
      path: '/me',
      name: 'me',
      component: () => import('@/views/MeView.vue'),
      meta: { auth: true, title: '個人中心' },
    },
    {
      path: '/me/calendar',
      name: 'calendar',
      component: () => import('@/views/CalendarView.vue'),
      meta: { auth: true, title: '行事曆' },
    },
    {
      path: '/me/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
      meta: { auth: true, title: '設定' },
    },
    {
      path: '/admin/reports',
      name: 'admin-reports',
      component: () => import('@/views/AdminReportsView.vue'),
      meta: { auth: true, admin: true, title: '檢舉管理' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { title: '找不到頁面' },
    },
  ],
  scrollBehavior(to: RouteLocationNormalized, from: RouteLocationNormalized, savedPosition) {
    if (savedPosition) return savedPosition
    // 同一路由只換 query（例如篩選條件）時不捲動
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

installGuards(router)

export default router
