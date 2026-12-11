import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { getPost, listComments, updatePostStatus } from '@/api/posts'
import { getProfile } from '@/api/users'
import type { Me, PostDetail, UserSummary } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import InviteDialog from '@/components/domain/InviteDialog.vue'
import PostDetailView from './PostDetailView.vue'

// 認證 store 會在模組載入時 import 真實 router；這裡換成最小替身，避免載入整個路由樹
vi.mock('@/router', () => ({
  default: { currentRoute: { value: { meta: {} } }, push: vi.fn() },
}))

vi.mock('@/api/posts', () => ({
  getPost: vi.fn(),
  listComments: vi.fn(),
  addComment: vi.fn(),
  deleteComment: vi.fn(),
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  savePost: vi.fn(),
  unsavePost: vi.fn(),
  updatePostStatus: vi.fn(),
  deletePost: vi.fn(),
}))

vi.mock('@/api/users', () => ({
  getProfile: vi.fn(),
}))

const ME_ID = 7
const AUTHOR_ID = 3

function user(id: number, nickname: string): UserSummary {
  return {
    id,
    username: `user${id}`,
    nickname,
    avatar_url: null,
    school: '測試大學',
    department: '資管系',
    grade: '大二',
  }
}

function makePost(overrides: Partial<PostDetail> = {}): PostDetail {
  return {
    id: 42,
    author: user(AUTHOR_ID, '小美'),
    category: 'course',
    subcategory: '課程問題',
    title: '微積分一起複習',
    excerpt: '想找人一起準備期中考',
    body: '每週三晚上在圖書館見面。',
    need_type: '考試準備',
    mode: 'online',
    time_slots: ['weekday_night'],
    headcount: null,
    recruit_status: null,
    image_url: null,
    tags: [{ id: 1, name: '微積分', category: 'course' }],
    like_count: 2,
    comment_count: 0,
    liked_by_me: false,
    saved_by_me: false,
    created_at: '2026-12-01T10:00:00',
    updated_at: '2026-12-01T10:00:00',
    ...overrides,
  }
}

let wrapper: VueWrapper | undefined

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/forum', name: 'forum', component: page },
      { path: '/forum/:id', name: 'post-detail', component: PostDetailView },
      { path: '/messages/:peerId', name: 'chat', component: page },
      { path: '/connections', name: 'connections', component: page },
      { path: '/users/:id', name: 'user-profile', component: page },
      { path: '/forum/:id/edit', name: 'post-edit', component: page },
    ],
  })
}

async function mountDetail(url: string, me: Partial<Me>) {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  const pinia = createPinia()
  setActivePinia(pinia)
  useAuthStore().setMe({ id: ME_ID, ...me } as Me)
  wrapper = mount(PostDetailView, {
    global: {
      plugins: [router, pinia],
      stubs: { InviteDialog: true },
    },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

function buttonByText(w: VueWrapper, text: string) {
  const button = w.findAll('button').find((b) => b.text() === text)
  if (!button) throw new Error(`button "${text}" not found`)
  return button
}

beforeEach(() => {
  vi.mocked(getPost).mockReset()
  vi.mocked(listComments).mockReset().mockResolvedValue([])
  vi.mocked(getProfile).mockReset().mockResolvedValue({ connection_status: 'none' } as never)
  vi.mocked(updatePostStatus).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('PostDetailView', () => {
  it('loads the post by the route id and renders it', async () => {
    vi.mocked(getPost).mockResolvedValueOnce(makePost())
    const { wrapper: w } = await mountDetail('/forum/42', { id: ME_ID })

    expect(getPost).toHaveBeenCalledWith(42)
    expect(w.find('h1').text()).toBe('微積分一起複習')
  })

  it('passes the post id to InviteDialog when sending an invitation from the post', async () => {
    vi.mocked(getPost).mockResolvedValueOnce(makePost())
    const { wrapper: w } = await mountDetail('/forum/42', { id: ME_ID })

    expect(w.findComponent(InviteDialog).props('open')).toBe(false)
    await buttonByText(w, '發送交流邀請').trigger('click')
    await flushPromises()

    const dialog = w.findComponent(InviteDialog)
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('postId')).toBe(42)
    expect(dialog.props('receiver')).toMatchObject({ id: AUTHOR_ID })
  })

  it('lets the author change the recruit status', async () => {
    const recruit = makePost({
      category: 'recruit',
      subcategory: '找讀書夥伴',
      recruit_status: 'open',
      headcount: 3,
    })
    vi.mocked(getPost).mockResolvedValueOnce(recruit)
    vi.mocked(updatePostStatus).mockResolvedValueOnce({ ...recruit, recruit_status: 'full' })
    const { wrapper: w } = await mountDetail('/forum/42', { id: AUTHOR_ID })

    await buttonByText(w, '已額滿').trigger('click')
    await flushPromises()

    expect(updatePostStatus).toHaveBeenCalledWith(42, { recruit_status: 'full' })
  })

  it('does not load the post again when the route moves to another page', async () => {
    vi.mocked(getPost).mockResolvedValue(makePost())
    const { wrapper: w, router } = await mountDetail('/forum/42', { id: ME_ID })
    expect(getPost).toHaveBeenCalledTimes(1)

    // 模擬 Transition out-in 期間仍掛載的舊頁面：route 已離開 post-detail
    await router.push('/forum')
    await flushPromises()

    expect(getPost).toHaveBeenCalledTimes(1)
    expect(getPost).not.toHaveBeenCalledWith(NaN)
    expect(w.text()).not.toContain('找不到這篇貼文')
  })
})
