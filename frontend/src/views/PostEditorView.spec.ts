import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { createPost, getPost, updatePost, updatePostStatus } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { Me, PostDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import PostEditorView from './PostEditorView.vue'

vi.mock('@/api/posts', () => ({
  getPost: vi.fn(),
  createPost: vi.fn(),
  updatePost: vi.fn(),
  updatePostStatus: vi.fn(),
}))
vi.mock('@/api/profile', () => ({ searchTags: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/uploads', () => ({ uploadImage: vi.fn() }))

const Stub = defineComponent({ render: () => h('div') })

let router: Router
let wrapper: VueWrapper | undefined

function makePost(overrides: Partial<PostDetail> = {}): PostDetail {
  return {
    id: 5,
    author: { id: 1 } as PostDetail['author'],
    category: 'course',
    subcategory: '課程問題',
    title: '會計學一起複習',
    excerpt: '',
    body: '每週一次。',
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
    created_at: '2026-12-01T00:00:00',
    updated_at: '2026-12-01T00:00:00',
    ...overrides,
  }
}

async function mountAt(path: string) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/forum', name: 'forum', component: Stub },
      { path: '/forum/new', name: 'post-new', component: PostEditorView },
      { path: '/forum/:id/edit', name: 'post-edit', component: PostEditorView },
      { path: '/forum/:id', name: 'post-detail', component: Stub },
    ],
  })
  await router.push(path)
  await router.isReady()
  const App = defineComponent({ render: () => h(RouterView) })
  wrapper = mount(App, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

function setMe(id: number): void {
  useAuthStore().me = { id } as Me
}

function clickButton(w: VueWrapper, selector: string, text: string): void {
  const btn = w.findAll(selector).find((b) => b.text() === text)
  if (!btn) throw new Error(`找不到按鈕：${text}`)
  return void btn.trigger('click')
}

async function fillCourseForm(w: VueWrapper): Promise<void> {
  clickButton(w, 'button.pe-cat', '課程交流')
  await flushPromises()
  clickButton(w, '[data-field="subcategory"] button', '課程問題')
  await flushPromises()
  await w.find('[data-field="title"] input').setValue('會計學一起複習')
  await w.find('[data-field="body"] textarea').setValue('每週一次，一起整理筆記。')
  await flushPromises()
}

function dialogOpen(): boolean {
  return (document.body.textContent ?? '').includes('離開這個頁面？')
}

beforeEach(() => {
  vi.mocked(getPost).mockReset()
  vi.mocked(createPost).mockReset()
  vi.mocked(updatePost).mockReset()
  vi.mocked(updatePostStatus).mockReset()
  setMe(1)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('PostEditorView 422 mapping', () => {
  it('FastAPI loc ["body","title"] 對應到標題，不會落在內容', async () => {
    vi.mocked(createPost).mockRejectedValue(
      new ApiError(422, 'validation_error', '輸入資料格式錯誤', [
        { loc: ['body', 'title'], msg: 'too long', type: 'string_too_long' },
      ]),
    )
    const w = await mountAt('/forum/new')
    await fillCourseForm(w)
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-field="title"]').text()).toContain('標題格式不正確')
    expect(w.find('[data-field="body"]').text()).not.toContain('格式不正確')
  })

  it('loc ["body","body"] 對應到內容', async () => {
    vi.mocked(createPost).mockRejectedValue(
      new ApiError(422, 'validation_error', '輸入資料格式錯誤', [{ loc: ['body', 'body'], msg: 'x' }]),
    )
    const w = await mountAt('/forum/new')
    await fillCourseForm(w)
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-field="body"]').text()).toContain('內容格式不正確')
    expect(w.find('[data-field="title"]').text()).not.toContain('格式不正確')
  })

  it('業務錯誤 code 直接顯示後端 detail 在對應欄位', async () => {
    vi.mocked(createPost).mockRejectedValue(new ApiError(422, 'invalid_subcategory', '子分類不屬於此分類'))
    const w = await mountAt('/forum/new')
    await fillCourseForm(w)
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(w.find('[data-field="subcategory"]').text()).toContain('子分類不屬於此分類')
  })
})

describe('PostEditorView author check', () => {
  it('非作者編輯時導回貼文頁', async () => {
    vi.mocked(getPost).mockResolvedValue(makePost({ author: { id: 2 } as PostDetail['author'] }))
    await mountAt('/forum/5/edit')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('post-detail')
    expect(useToastStore().items.some((t) => t.text === '只有作者可以編輯這則貼文')).toBe(true)
  })
})

describe('PostEditorView leave guard', () => {
  it('有未儲存內容時離開會先出現確認', async () => {
    const w = await mountAt('/forum/new')
    await w.find('[data-field="title"] input').setValue('還沒存')
    await flushPromises()

    await router.push('/forum')
    await flushPromises()
    expect(router.currentRoute.value.name).toBe('post-new')
    expect(dialogOpen()).toBe(true)
  })

  it('成功儲存後導向貼文頁，不被守衛擋下', async () => {
    vi.mocked(createPost).mockResolvedValue(makePost({ id: 9 }))
    const w = await mountAt('/forum/new')
    await fillCourseForm(w)
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.name).toBe('post-detail')
    expect(router.currentRoute.value.params.id).toBe('9')
    expect(dialogOpen()).toBe(false)
  })

  it('編輯儲存後招募狀態失敗，也不會誤觸未儲存確認', async () => {
    const recruit = makePost({
      category: 'recruit',
      subcategory: '找活動夥伴',
      recruit_status: 'open',
    })
    vi.mocked(getPost).mockResolvedValue(recruit)
    vi.mocked(updatePost).mockResolvedValue(recruit)
    vi.mocked(updatePostStatus).mockRejectedValue(new ApiError(400, 'not_recruit_post', '非招募貼文'))
    const w = await mountAt('/forum/5/edit')
    await flushPromises()

    clickButton(w, '[data-field="recruit_status"] button', '已額滿')
    await flushPromises()
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(updatePostStatus).toHaveBeenCalled()
    await router.push('/forum')
    await flushPromises()
    // 儲存 PATCH 已成功，基準已更新，離開不應被擋
    expect(dialogOpen()).toBe(false)
    expect(router.currentRoute.value.name).toBe('forum')
  })
})
