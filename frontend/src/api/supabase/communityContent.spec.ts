import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { callRpc } from './rpc'
import { communityContentSupabase as api } from './communityContent'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

const rpc = vi.mocked(callRpc)

describe('communityContentSupabase', () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue(null)
  })

  it('announcements：RPC 名稱與參數', async () => {
    await api.listAnnouncements(3)
    expect(rpc).toHaveBeenLastCalledWith('api_list_announcements', { p_cid: 3 })
    await api.createAnnouncement(3, { title: 't', body: 'b', is_pinned: true })
    expect(rpc).toHaveBeenLastCalledWith('api_create_announcement', {
      p_cid: 3,
      p_body: { title: 't', body: 'b', is_pinned: true },
    })
    await api.updateAnnouncement(3, 9, { title: 'x' })
    expect(rpc).toHaveBeenLastCalledWith('api_update_announcement', { p_cid: 3, p_aid: 9, p_body: { title: 'x' } })
    await api.deleteAnnouncement(3, 9)
    expect(rpc).toHaveBeenLastCalledWith('api_delete_announcement', { p_cid: 3, p_aid: 9 })
  })

  it('回傳 DTO 原樣不轉換', async () => {
    const dto = [{ id: 1, community_id: 3 }]
    rpc.mockResolvedValue(dto)
    await expect(api.listAnnouncements(3)).resolves.toBe(dto)
  })

  it('delete 類方法回傳 undefined', async () => {
    await expect(api.deleteAnnouncement(3, 9)).resolves.toBeUndefined()
    await expect(api.deleteGoal(3, 4)).resolves.toBeUndefined()
  })

  it('listCommunityMessages：p_query 帶 before_id 與 limit', async () => {
    await api.listCommunityMessages(3, { before_id: 50, limit: 20 })
    expect(rpc).toHaveBeenLastCalledWith('api_list_community_messages', {
      p_cid: 3,
      p_query: { before_id: 50, limit: 20 },
    })
  })

  it('listCommunityMessages：沒給參數時 p_query 沒有任何有值的欄位', async () => {
    await api.listCommunityMessages(3)
    const args = rpc.mock.calls[0][1] as { p_cid: number; p_query: Record<string, unknown> }
    expect(args.p_cid).toBe(3)
    expect(JSON.parse(JSON.stringify(args.p_query))).toEqual({})
  })

  it('sendCommunityMessage：p_body 原樣傳入', async () => {
    await api.sendCommunityMessage(3, { body: 'hi' })
    expect(rpc).toHaveBeenLastCalledWith('api_send_community_message', { p_cid: 3, p_body: { body: 'hi' } })
  })

  it('goals：RPC 名稱與參數', async () => {
    await api.listGoals(3)
    expect(rpc).toHaveBeenLastCalledWith('api_list_goals', { p_cid: 3 })
    await api.createGoal(3, { title: 'g', items: ['a'], due_date: null })
    expect(rpc).toHaveBeenLastCalledWith('api_create_goal', {
      p_cid: 3,
      p_body: { title: 'g', items: ['a'], due_date: null },
    })
    await api.updateGoal(3, 4, { description: 'd' })
    expect(rpc).toHaveBeenLastCalledWith('api_update_goal', { p_cid: 3, p_gid: 4, p_body: { description: 'd' } })
    await api.deleteGoal(3, 4)
    expect(rpc).toHaveBeenLastCalledWith('api_delete_goal', { p_cid: 3, p_gid: 4 })
  })

  it('goal items：RPC 名稱與參數', async () => {
    await api.addGoalItem(3, 4, { title: 'i' })
    expect(rpc).toHaveBeenLastCalledWith('api_add_goal_item', { p_cid: 3, p_gid: 4, p_body: { title: 'i' } })
    await api.deleteGoalItem(3, 7)
    expect(rpc).toHaveBeenLastCalledWith('api_delete_goal_item', { p_cid: 3, p_item_id: 7 })
    await api.completeGoalItem(3, 7)
    expect(rpc).toHaveBeenLastCalledWith('api_complete_goal_item', { p_cid: 3, p_item_id: 7 })
    await api.uncompleteGoalItem(3, 7)
    expect(rpc).toHaveBeenLastCalledWith('api_uncomplete_goal_item', { p_cid: 3, p_item_id: 7 })
  })

  it('錯誤原樣往上拋', async () => {
    const err = new ApiError(403, 'not_member', '僅限社群成員')
    rpc.mockRejectedValue(err)
    await expect(api.listGoals(3)).rejects.toBe(err)
    await expect(api.deleteGoal(3, 4)).rejects.toBe(err)
  })
})
