import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { addComment, deleteComment, listComments } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { Comment, UserSummary } from '@/api/types'
import CommentThread from './CommentThread.vue'

vi.mock('@/api/posts', () => ({
  listComments: vi.fn(),
  addComment: vi.fn(),
  deleteComment: vi.fn(),
}))

const POST_AUTHOR_ID = 1
const ME_ID = 7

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

function comment(overrides: Partial<Comment> & { id: number; author: UserSummary }): Comment {
  return {
    post_id: 10,
    parent_id: null,
    body: `留言 ${overrides.id}`,
    created_at: '2026-12-01T10:00:00',
    replies: [],
    ...overrides,
  }
}

const topByMe = comment({ id: 101, author: user(ME_ID, '我') })
const topByOther = comment({
  id: 102,
  author: user(3, '小美'),
  body: '我也想一起讀',
  replies: [comment({ id: 201, parent_id: 102, author: user(4, '小傑'), body: '好啊' })],
})

let wrapper: VueWrapper | undefined

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/users/:id', component: page },
    ],
  })
}

function mountThread(currentUserId: number | null = ME_ID) {
  wrapper = mount(CommentThread, {
    props: { postId: 10, postAuthorId: POST_AUTHOR_ID, currentUserId },
    global: { plugins: [makeRouter()] },
    attachTo: document.body,
  })
  return wrapper
}

beforeEach(() => {
  // 每次回傳深拷貝，避免元件對本地樹狀結構的修改汙染其他測試
  vi.mocked(listComments).mockImplementation(async () => structuredClone([topByMe, topByOther]))
  vi.mocked(addComment).mockReset()
  vi.mocked(deleteComment).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('CommentThread', () => {
  it('loads comments and renders replies nested under their top-level comment', async () => {
    const w = mountThread()
    await flushPromises()

    expect(listComments).toHaveBeenCalledWith(10)
    expect(w.find('.comment-thread__count').text()).toBe('3')
    const tops = w.findAll('.comment-thread__top')
    expect(tops).toHaveLength(2)
    expect(tops[1].find('.comment-thread__replies').text()).toContain('好啊')
    expect(w.emitted('count')?.at(-1)).toEqual([3])
  })

  it('shows the empty state when there are no comments', async () => {
    vi.mocked(listComments).mockResolvedValueOnce([])
    const w = mountThread()
    await flushPromises()

    expect(w.text()).toContain('還沒有留言')
  })

  it('shows an error with a retry button when loading fails', async () => {
    vi.mocked(listComments).mockRejectedValueOnce(new ApiError(500, 'server', '留言服務暫時無法使用'))
    const w = mountThread()
    await flushPromises()

    expect(w.find('[role="alert"]').text()).toContain('留言服務暫時無法使用')

    vi.mocked(listComments).mockResolvedValueOnce([topByMe])
    const retry = w.findAll('button').find((b) => b.text().includes('重新載入留言'))
    await retry!.trigger('click')
    await flushPromises()
    expect(w.findAll('.comment-thread__top')).toHaveLength(1)
  })

  it('posts a reply with parent_id and places it under the parent comment', async () => {
    const reply = comment({ id: 300, parent_id: 102, author: user(ME_ID, '我'), body: '我加入' })
    vi.mocked(addComment).mockResolvedValueOnce(reply)
    const w = mountThread()
    await flushPromises()

    const replyButton = w
      .findAll('.comment-thread__top')[1]
      .findAll('button')
      .find((b) => b.text() === '回覆')
    await replyButton!.trigger('click')

    const textarea = w.find('.comment-thread__reply-form textarea')
    await textarea.setValue('  我加入  ')
    await w.find('.comment-thread__reply-form').trigger('submit')
    await flushPromises()

    expect(addComment).toHaveBeenCalledWith(10, { body: '我加入', parent_id: 102 })
    const nested = w.findAll('.comment-thread__top')[1].findAll('.comment-thread__replies li')
    expect(nested).toHaveLength(2)
    expect(nested[1].text()).toContain('我加入')
    expect(w.find('.comment-thread__reply-form').exists()).toBe(false)
  })

  it('marks the reply button expanded and focuses the reply textarea on open', async () => {
    const w = mountThread()
    await flushPromises()

    const replyButton = w
      .findAll('.comment-thread__top')[1]
      .findAll('button')
      .find((b) => b.text() === '回覆')!
    expect(replyButton.attributes('aria-expanded')).toBe('false')

    await replyButton.trigger('click')
    await flushPromises()

    expect(replyButton.attributes('aria-expanded')).toBe('true')
    const textarea = w.find('.comment-thread__reply-form textarea').element as HTMLTextAreaElement
    expect(document.activeElement).toBe(textarea)
  })

  it('rejects an empty top-level comment without calling the API', async () => {
    const w = mountThread()
    await flushPromises()

    await w.find('form.comment-thread__composer').trigger('submit')
    await flushPromises()

    expect(addComment).not.toHaveBeenCalled()
    expect(w.text()).toContain('請輸入留言內容')
  })

  it('shows the server error under the composer field when posting fails', async () => {
    vi.mocked(addComment).mockRejectedValueOnce(new ApiError(422, 'validation', '留言內容不可為空'))
    const w = mountThread()
    await flushPromises()

    await w.find('form.comment-thread__composer textarea').setValue('hello')
    await w.find('form.comment-thread__composer').trigger('submit')
    await flushPromises()

    expect(addComment).toHaveBeenCalledWith(10, { body: 'hello', parent_id: null })
    expect(w.text()).toContain('留言內容不可為空')
  })

  it('hides delete on comments the user does not own or moderate', async () => {
    const w = mountThread(ME_ID)
    await flushPromises()

    const tops = w.findAll('.comment-thread__top')
    // 第一則是自己的留言 → 可刪；第二則是別人的，且我不是貼文作者 → 不可刪
    expect(tops[0].findAll('button').some((b) => b.text() === '刪除')).toBe(true)
    expect(tops[1].findAll('button').some((b) => b.text() === '刪除')).toBe(false)
  })

  it('lets the post author delete any comment', async () => {
    const w = mountThread(POST_AUTHOR_ID)
    await flushPromises()

    const tops = w.findAll('.comment-thread__top')
    expect(tops[1].findAll('button').some((b) => b.text() === '刪除')).toBe(true)
  })

  it('hides the composer for logged-out viewers', async () => {
    const w = mountThread(null)
    await flushPromises()

    expect(w.find('form.comment-thread__composer').exists()).toBe(false)
    expect(w.findAll('.comment-thread__top').every((t) => !t.text().includes('回覆'))).toBe(true)
  })
})
