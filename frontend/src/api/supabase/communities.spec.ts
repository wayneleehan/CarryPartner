import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { communitiesSupabase as api } from './communities'
import { callRpc } from './rpc'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

const rpc = vi.mocked(callRpc)

describe('communitiesSupabase', () => {
  beforeEach(() => {
    rpc.mockReset().mockResolvedValue(null)
  })

  it('listCommunities：整個 query 放進 p_query', async () => {
    await api.listCommunities({ q: 'a', mine: true, member_id: 4, sort: 'newest', page: 2, page_size: 10 })
    expect(rpc).toHaveBeenLastCalledWith('api_list_communities', {
      p_query: { q: 'a', mine: true, member_id: 4, sort: 'newest', page: 2, page_size: 10 },
    })
  })

  it('getRecommendedCommunities：預設 6，小數取 floor', async () => {
    await api.getRecommendedCommunities()
    expect(rpc).toHaveBeenLastCalledWith('api_get_recommended_communities', { p_limit: 6 })
    await api.getRecommendedCommunities(3.9)
    expect(rpc).toHaveBeenLastCalledWith('api_get_recommended_communities', { p_limit: 3 })
  })

  it('建立、讀取、更新：RPC 名稱與參數', async () => {
    const body = {
      name: 'n',
      category: 'course' as const,
      tags: [],
      description: 'd',
      max_members: 5,
      visibility: 'public' as const,
    }
    await api.createCommunity(body)
    expect(rpc).toHaveBeenLastCalledWith('api_create_community', { p_body: body })
    await api.getCommunity(7)
    expect(rpc).toHaveBeenLastCalledWith('api_get_community', { p_id: 7 })
    await api.updateCommunity(7, { name: 'x' })
    expect(rpc).toHaveBeenLastCalledWith('api_update_community', { p_id: 7, p_body: { name: 'x' } })
  })

  it('刪除、加入、退出', async () => {
    await api.deleteCommunity(7)
    expect(rpc).toHaveBeenLastCalledWith('api_delete_community', { p_id: 7 })
    await api.joinCommunity(7, { invite_code: 'abc', message: 'hi' })
    expect(rpc).toHaveBeenLastCalledWith('api_join_community', { p_id: 7, p_body: { invite_code: 'abc', message: 'hi' } })
    await api.joinCommunity(7, {})
    expect(rpc).toHaveBeenLastCalledWith('api_join_community', { p_id: 7, p_body: {} })
    await api.leaveCommunity(7)
    expect(rpc).toHaveBeenLastCalledWith('api_leave_community', { p_id: 7 })
  })

  it('成員與角色', async () => {
    await api.listMembers(7)
    expect(rpc).toHaveBeenLastCalledWith('api_list_members', { p_id: 7 })
    await api.updateMemberRole(7, 3, { role: 'admin' })
    expect(rpc).toHaveBeenLastCalledWith('api_update_member_role', { p_id: 7, p_user_id: 3, p_body: { role: 'admin' } })
    await api.removeMember(7, 3)
    expect(rpc).toHaveBeenLastCalledWith('api_remove_member', { p_id: 7, p_user_id: 3 })
  })

  it('入會申請與邀請', async () => {
    await api.listJoinRequests(7)
    expect(rpc).toHaveBeenLastCalledWith('api_list_join_requests', { p_id: 7 })
    await api.approveJoinRequest(7, 11)
    expect(rpc).toHaveBeenLastCalledWith('api_approve_join_request', { p_id: 7, p_request_id: 11 })
    await api.rejectJoinRequest(7, 11)
    expect(rpc).toHaveBeenLastCalledWith('api_reject_join_request', { p_id: 7, p_request_id: 11 })
    await api.inviteMember(7, { user_id: 9 })
    expect(rpc).toHaveBeenLastCalledWith('api_invite_member', { p_id: 7, p_body: { user_id: 9 } })
    await api.regenerateInviteCode(7)
    expect(rpc).toHaveBeenLastCalledWith('api_regenerate_invite_code', { p_id: 7 })
    await api.listMyCommunityInvites()
    expect(rpc).toHaveBeenLastCalledWith('api_list_my_community_invites')
    await api.acceptCommunityInvite(11)
    expect(rpc).toHaveBeenLastCalledWith('api_accept_community_invite', { p_request_id: 11 })
    await api.declineCommunityInvite(11)
    expect(rpc).toHaveBeenLastCalledWith('api_decline_community_invite', { p_request_id: 11 })
  })

  it('回傳 DTO 原樣不轉換', async () => {
    const dto = { items: [], total: 0, page: 1, page_size: 20 }
    rpc.mockResolvedValue(dto)
    await expect(api.listCommunities({})).resolves.toBe(dto)
  })

  it('void 類方法回傳 undefined', async () => {
    await expect(api.deleteCommunity(7)).resolves.toBeUndefined()
    await expect(api.leaveCommunity(7)).resolves.toBeUndefined()
    await expect(api.removeMember(7, 3)).resolves.toBeUndefined()
  })

  it('RPC 錯誤原樣往上拋', async () => {
    rpc.mockRejectedValue(new ApiError(409, 'community_full', '社群人數已滿'))
    await expect(api.joinCommunity(7, {})).rejects.toMatchObject({ status: 409, code: 'community_full' })
  })
})
