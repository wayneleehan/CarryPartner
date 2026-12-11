import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { likePost, savePost, unlikePost, unsavePost } from '@/api/posts'
import { ApiError } from '@/api/errors'
import PostEngagement from './PostEngagement.vue'

vi.mock('@/api/posts', () => ({
  likePost: vi.fn(),
  unlikePost: vi.fn(),
  savePost: vi.fn(),
  unsavePost: vi.fn(),
}))

function mountEngagement(props: Partial<{ likeCount: number; likedByMe: boolean; savedByMe: boolean }> = {}) {
  return mount(PostEngagement, {
    props: { postId: 5, likeCount: 2, likedByMe: false, savedByMe: false, ...props },
    global: { plugins: [createPinia()] },
  })
}

function buttons(w: ReturnType<typeof mountEngagement>) {
  return w.findAll('button')
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(likePost).mockReset()
  vi.mocked(unlikePost).mockReset()
  vi.mocked(savePost).mockReset()
  vi.mocked(unsavePost).mockReset()
})

describe('PostEngagement', () => {
  it('optimistically increments likes and reconciles with the server response', async () => {
    vi.mocked(likePost).mockResolvedValueOnce({ like_count: 3, liked_by_me: true })
    const w = mountEngagement()

    await buttons(w)[0].trigger('click')
    expect(buttons(w)[0].text()).toContain('讚 3')
    expect(likePost).toHaveBeenCalledWith(5)

    await flushPromises()
    expect(w.emitted('updated')?.at(-1)).toEqual([{ like_count: 3, liked_by_me: true }])
  })

  it('calls unlikePost when the post is already liked', async () => {
    vi.mocked(unlikePost).mockResolvedValueOnce({ like_count: 1, liked_by_me: false })
    const w = mountEngagement({ likeCount: 2, likedByMe: true })

    await buttons(w)[0].trigger('click')
    await flushPromises()

    expect(unlikePost).toHaveBeenCalledWith(5)
    expect(buttons(w)[0].text()).toContain('讚 1')
  })

  it('reverts the like state when the request fails', async () => {
    vi.mocked(likePost).mockRejectedValueOnce(new ApiError(500, 'server', '按讚失敗'))
    const w = mountEngagement({ likeCount: 2 })

    await buttons(w)[0].trigger('click')
    await flushPromises()

    expect(buttons(w)[0].text()).toContain('讚 2')
    expect(w.emitted('updated')).toBeUndefined()
  })

  it('toggles save and shows the saved label', async () => {
    vi.mocked(savePost).mockResolvedValueOnce({ saved: true })
    const w = mountEngagement()

    await buttons(w)[1].trigger('click')
    await flushPromises()

    expect(savePost).toHaveBeenCalledWith(5)
    expect(buttons(w)[1].text()).toContain('已收藏')
    expect(buttons(w)[1].attributes('aria-pressed')).toBe('true')
    expect(w.emitted('updated')?.at(-1)).toEqual([{ saved_by_me: true }])
  })

  it('calls unsavePost when the post is already saved', async () => {
    vi.mocked(unsavePost).mockResolvedValueOnce({ saved: false })
    const w = mountEngagement({ savedByMe: true })

    await buttons(w)[1].trigger('click')
    await flushPromises()

    expect(unsavePost).toHaveBeenCalledWith(5)
    expect(buttons(w)[1].text()).toContain('收藏')
  })

  it('follows prop changes from the parent', async () => {
    const w = mountEngagement({ likeCount: 2 })
    await w.setProps({ likeCount: 9, likedByMe: true })

    expect(buttons(w)[0].text()).toContain('讚 9')
  })
})
