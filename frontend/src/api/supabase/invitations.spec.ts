import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))
import { callRpc } from './rpc'
import { invitationsSupabase } from './invitations'

const rpc = vi.mocked(callRpc)

beforeEach(() => rpc.mockReset())

describe('invitationsSupabase', () => {
  it('sendInvitation passes the body through and returns the DTO untouched', async () => {
    const dto = { id: 7, status: 'pending' }
    rpc.mockResolvedValueOnce(dto)
    const body = { receiver_id: 3, purpose: 'skill' as const, message: '嗨', post_id: 9 }
    await expect(invitationsSupabase.sendInvitation(body)).resolves.toBe(dto)
    expect(rpc).toHaveBeenCalledWith('api_send_invitation', { p_body: body })
  })

  it('listInvitations sends the query, or an empty object when omitted', async () => {
    rpc.mockResolvedValue([])
    await invitationsSupabase.listInvitations({ box: 'sent', status: 'all' })
    expect(rpc).toHaveBeenLastCalledWith('api_list_invitations', { p_query: { box: 'sent', status: 'all' } })
    await invitationsSupabase.listInvitations()
    expect(rpc).toHaveBeenLastCalledWith('api_list_invitations', { p_query: {} })
  })

  it.each([
    ['acceptInvitation', 'api_accept_invitation'],
    ['declineInvitation', 'api_decline_invitation'],
    ['cancelInvitation', 'api_cancel_invitation'],
  ] as const)('%s calls %s with p_id', async (method, fn) => {
    rpc.mockResolvedValueOnce({})
    await invitationsSupabase[method](42)
    expect(rpc).toHaveBeenCalledWith(fn, { p_id: 42 })
  })

  it('listConnections maps q to p_q, null when omitted', async () => {
    rpc.mockResolvedValue([])
    await invitationsSupabase.listConnections('yuki')
    expect(rpc).toHaveBeenLastCalledWith('api_list_connections', { p_q: 'yuki' })
    await invitationsSupabase.listConnections()
    expect(rpc).toHaveBeenLastCalledWith('api_list_connections', { p_q: null })
  })

  it('removeConnection resolves to undefined', async () => {
    rpc.mockResolvedValueOnce(null)
    await expect(invitationsSupabase.removeConnection(5)).resolves.toBeUndefined()
    expect(rpc).toHaveBeenCalledWith('api_remove_connection', { p_id: 5 })
  })

  it('propagates ApiError from the rpc layer', async () => {
    rpc.mockRejectedValueOnce(new ApiError(409, 'invitation_pending', '已送出邀請，等待對方回覆'))
    await expect(
      invitationsSupabase.sendInvitation({ receiver_id: 3, purpose: 'skill', message: '' }),
    ).rejects.toMatchObject({ status: 409, code: 'invitation_pending' })
  })
})
