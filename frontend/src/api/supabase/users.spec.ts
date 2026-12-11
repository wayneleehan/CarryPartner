import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { callRpc } from './rpc'
import { usersSupabase } from './users'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

describe('usersSupabase', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset().mockResolvedValue(null)
  })

  it('getProfile → api_get_profile(p_id) 並回傳 RPC 結果', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 5 })
    await expect(usersSupabase.getProfile(5)).resolves.toEqual({ id: 5 })
    expect(callRpc).toHaveBeenCalledWith('api_get_profile', { p_id: 5 })
  })

  it.each([
    ['saveUser', 'api_save_user'],
    ['unsaveUser', 'api_unsave_user'],
    ['blockUser', 'api_block_user'],
    ['unblockUser', 'api_unblock_user'],
    ['hideMyBadge', 'api_hide_my_badge'],
    ['restoreMyBadge', 'api_restore_my_badge'],
  ] as const)('%s → %s(p_id)，回傳 undefined', async (method, rpc) => {
    await expect(usersSupabase[method](3)).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenCalledWith(rpc, { p_id: 3 })
  })

  it.each([
    ['listSavedUsers', 'api_list_saved_users'],
    ['listBlocks', 'api_list_blocks'],
    ['listMyBadges', 'api_list_my_badges'],
  ] as const)('%s → %s（不帶參數）', async (method, rpc) => {
    vi.mocked(callRpc).mockResolvedValue([{ id: 1 }])
    await expect(usersSupabase[method]()).resolves.toEqual([{ id: 1 }])
    expect(callRpc).toHaveBeenCalledWith(rpc)
  })

  it('reportUser → api_report_user(p_body)，回傳 {id}', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 11 })
    const body = { target_user_id: 2, reason: 'spam', detail: 'x' } as const
    await expect(usersSupabase.reportUser(body)).resolves.toEqual({ id: 11 })
    expect(callRpc).toHaveBeenCalledWith('api_report_user', { p_body: body })
  })

  it('giveBadge → api_give_badge(p_user_id, p_body)，回傳 BadgeSummary[]', async () => {
    const summaries = [{ badge_type: 'leader', label: '帶隊能力', count: 1, given_by_me: true }]
    vi.mocked(callRpc).mockResolvedValue(summaries)
    await expect(usersSupabase.giveBadge(4, { badge_type: 'leader' })).resolves.toEqual(summaries)
    expect(callRpc).toHaveBeenCalledWith('api_give_badge', { p_user_id: 4, p_body: { badge_type: 'leader' } })
  })

  it('withdrawBadge → api_withdraw_badge(p_user_id, p_badge_type)，回傳 undefined', async () => {
    await expect(usersSupabase.withdrawBadge(4, 'creative')).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenCalledWith('api_withdraw_badge', { p_user_id: 4, p_badge_type: 'creative' })
  })

  it('RPC 的 ApiError 原樣往外丟（讀取與寫入都是）', async () => {
    const err = new ApiError(404, 'user_not_found', '找不到使用者')
    vi.mocked(callRpc).mockRejectedValue(err)
    await expect(usersSupabase.getProfile(1)).rejects.toBe(err)
    await expect(usersSupabase.blockUser(1)).rejects.toBe(err)
    await expect(usersSupabase.giveBadge(1, { badge_type: 'leader' })).rejects.toBe(err)
  })
})
