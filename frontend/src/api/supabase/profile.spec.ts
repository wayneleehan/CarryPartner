import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { callRpc } from './rpc'
import { profileSupabase } from './profile'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

describe('profileSupabase', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset().mockResolvedValue(null)
  })

  it('updateProfile → api_update_profile(p_body) 並回傳 RPC 結果', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 1, bio: 'x' })
    const body = { bio: 'x', avatar_url: null }
    await expect(profileSupabase.updateProfile(body)).resolves.toEqual({ id: 1, bio: 'x' })
    expect(callRpc).toHaveBeenCalledWith('api_update_profile', { p_body: body })
  })

  it('listMyTags → api_list_my_tags（不帶參數）', async () => {
    vi.mocked(callRpc).mockResolvedValue([{ id: 1 }])
    await expect(profileSupabase.listMyTags()).resolves.toEqual([{ id: 1 }])
    expect(callRpc).toHaveBeenCalledWith('api_list_my_tags')
  })

  it('addMyTag → api_add_my_tag(p_body)', async () => {
    const body = { name: '微積分', category: 'course', kind: 'have', note: '熟' } as const
    await profileSupabase.addMyTag(body)
    expect(callRpc).toHaveBeenCalledWith('api_add_my_tag', { p_body: body })
  })

  it('updateMyTag → api_update_my_tag(p_id, p_body)', async () => {
    await profileSupabase.updateMyTag(7, { note: 'n', kind: 'want' })
    expect(callRpc).toHaveBeenCalledWith('api_update_my_tag', { p_id: 7, p_body: { note: 'n', kind: 'want' } })
  })

  it('deleteMyTag → api_delete_my_tag(p_id)，回傳 undefined', async () => {
    await expect(profileSupabase.deleteMyTag(9)).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenCalledWith('api_delete_my_tag', { p_id: 9 })
  })

  it('searchTags → api_search_tags(p_query)，查詢物件原樣傳入', async () => {
    const q = { category: 'skill', q: 'py', limit: 5 } as const
    await profileSupabase.searchTags(q)
    expect(callRpc).toHaveBeenCalledWith('api_search_tags', { p_query: q })
  })

  it('searchTags 空查詢也傳 p_query（SQL 端 null/空物件都可）', async () => {
    await profileSupabase.searchTags({})
    expect(callRpc).toHaveBeenCalledWith('api_search_tags', { p_query: {} })
  })

  it('RPC 的 ApiError 原樣往外丟', async () => {
    const err = new ApiError(409, 'tag_exists', '已加入過這個標籤')
    vi.mocked(callRpc).mockRejectedValue(err)
    await expect(profileSupabase.addMyTag({ name: 'a', category: 'skill', kind: 'have' })).rejects.toBe(err)
    await expect(profileSupabase.deleteMyTag(1)).rejects.toBe(err)
  })
})
