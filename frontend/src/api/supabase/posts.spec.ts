import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import type { PostCreateIn } from '../types'
import { postsSupabase } from './posts'
import { callRpc } from './rpc'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

describe('postsSupabase', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset().mockResolvedValue(null)
  })

  it('listPosts → api_list_posts(p_query)，原樣傳入查詢並回傳 Page', async () => {
    const page = { items: [{ id: 1 }], total: 1, page: 2, page_size: 5 }
    vi.mocked(callRpc).mockResolvedValue(page)
    const q = { q: 'vue', category: 'recruit', tag: '攝影', tag_category: 'interest', mode: 'online', sort: 'popular', page: 2, page_size: 5 } as const
    await expect(postsSupabase.listPosts(q)).resolves.toBe(page)
    expect(callRpc).toHaveBeenCalledWith('api_list_posts', { p_query: q })
  })

  it('listPosts 空查詢也傳 p_query', async () => {
    await postsSupabase.listPosts({})
    expect(callRpc).toHaveBeenCalledWith('api_list_posts', { p_query: {} })
  })

  it('getPost → api_get_post(p_id)', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 9 })
    await expect(postsSupabase.getPost(9)).resolves.toEqual({ id: 9 })
    expect(callRpc).toHaveBeenCalledWith('api_get_post', { p_id: 9 })
  })

  it('createPost → api_create_post(p_body)', async () => {
    const body: PostCreateIn = {
      category: 'course',
      subcategory: '課程問題',
      title: 't',
      body: 'b',
      tags: [{ category: 'course', name: '微積分' }],
      mode: 'any',
      time_slots: ['flexible'],
    }
    vi.mocked(callRpc).mockResolvedValue({ id: 3 })
    await expect(postsSupabase.createPost(body)).resolves.toEqual({ id: 3 })
    expect(callRpc).toHaveBeenCalledWith('api_create_post', { p_body: body })
  })

  it('updatePost → api_update_post(p_id, p_body)（部分更新原樣傳入）', async () => {
    await postsSupabase.updatePost(4, { title: 'new', headcount: null })
    expect(callRpc).toHaveBeenCalledWith('api_update_post', { p_id: 4, p_body: { title: 'new', headcount: null } })
  })

  it('updatePostStatus → api_update_post_status(p_id, p_body)', async () => {
    await postsSupabase.updatePostStatus(4, { recruit_status: 'full' })
    expect(callRpc).toHaveBeenCalledWith('api_update_post_status', { p_id: 4, p_body: { recruit_status: 'full' } })
  })

  it.each([
    ['likePost', 'api_like_post', { like_count: 1, liked_by_me: true }],
    ['unlikePost', 'api_unlike_post', { like_count: 0, liked_by_me: false }],
    ['savePost', 'api_save_post', { saved: true }],
    ['unsavePost', 'api_unsave_post', { saved: false }],
  ] as const)('%s → %s(p_id)，回傳 RPC 結果', async (method, rpc, out) => {
    vi.mocked(callRpc).mockResolvedValue(out)
    await expect(postsSupabase[method](6)).resolves.toEqual(out)
    expect(callRpc).toHaveBeenCalledWith(rpc, { p_id: 6 })
  })

  it('deletePost / deleteComment → 回傳 undefined', async () => {
    await expect(postsSupabase.deletePost(2)).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenLastCalledWith('api_delete_post', { p_id: 2 })
    await expect(postsSupabase.deleteComment(8)).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenLastCalledWith('api_delete_comment', { p_id: 8 })
  })

  it('listComments → api_list_comments(p_post_id)', async () => {
    vi.mocked(callRpc).mockResolvedValue([{ id: 1, replies: [] }])
    await expect(postsSupabase.listComments(7)).resolves.toEqual([{ id: 1, replies: [] }])
    expect(callRpc).toHaveBeenCalledWith('api_list_comments', { p_post_id: 7 })
  })

  it('addComment → api_add_comment(p_post_id, p_body)，帶 parent_id', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 12, replies: [] })
    await expect(postsSupabase.addComment(7, { body: 'hi', parent_id: 3 })).resolves.toEqual({ id: 12, replies: [] })
    expect(callRpc).toHaveBeenCalledWith('api_add_comment', { p_post_id: 7, p_body: { body: 'hi', parent_id: 3 } })
  })

  it('listSavedPosts → api_list_saved_posts（不帶參數）', async () => {
    vi.mocked(callRpc).mockResolvedValue([{ id: 1 }])
    await expect(postsSupabase.listSavedPosts()).resolves.toEqual([{ id: 1 }])
    expect(callRpc).toHaveBeenCalledWith('api_list_saved_posts')
  })

  it('RPC 錯誤原樣往外拋（ApiError 由 callRpc 轉換）', async () => {
    const err = new ApiError(403, 'not_author', '只有作者可以編輯此貼文')
    vi.mocked(callRpc).mockRejectedValue(err)
    await expect(postsSupabase.updatePost(1, { title: 'x' })).rejects.toBe(err)
    await expect(postsSupabase.deletePost(1)).rejects.toBe(err)
  })
})
