import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))
import { callRpc } from './rpc'
import { messagesSupabase } from './messages'

const rpc = vi.mocked(callRpc)

beforeEach(() => rpc.mockReset())

describe('messagesSupabase', () => {
  it('listConversations calls api_list_conversations without arguments', async () => {
    const dto = [{ unread_count: 1 }]
    rpc.mockResolvedValueOnce(dto)
    await expect(messagesSupabase.listConversations()).resolves.toBe(dto)
    expect(rpc).toHaveBeenCalledWith('api_list_conversations')
  })

  it('listMessages maps the peer id and cursor query', async () => {
    rpc.mockResolvedValue({ items: [], has_more: false })
    await messagesSupabase.listMessages(8, { before_id: 20, limit: 10 })
    expect(rpc).toHaveBeenLastCalledWith('api_list_messages', { p_peer_id: 8, p_query: { before_id: 20, limit: 10 } })
    await messagesSupabase.listMessages(8)
    expect(rpc).toHaveBeenLastCalledWith('api_list_messages', { p_peer_id: 8, p_query: {} })
  })

  it('sendMessage sends the body untouched (trimming and validation are server-side)', async () => {
    rpc.mockResolvedValueOnce({ id: 1 })
    await messagesSupabase.sendMessage(8, { body: '  嗨  ' })
    expect(rpc).toHaveBeenCalledWith('api_send_message', { p_peer_id: 8, p_body: { body: '  嗨  ' } })
  })

  it('markRead and getUnreadCount return the UnreadOut as-is', async () => {
    rpc.mockResolvedValueOnce({ total: 2 })
    await expect(messagesSupabase.markRead(8)).resolves.toEqual({ total: 2 })
    expect(rpc).toHaveBeenLastCalledWith('api_mark_read', { p_peer_id: 8 })
    rpc.mockResolvedValueOnce({ total: 5 })
    await expect(messagesSupabase.getUnreadCount()).resolves.toEqual({ total: 5 })
    expect(rpc).toHaveBeenLastCalledWith('api_get_unread_count')
  })

  it('propagates ApiError from the rpc layer', async () => {
    rpc.mockRejectedValueOnce(new ApiError(429, 'rate_limited', '操作太頻繁，請稍後再試'))
    await expect(messagesSupabase.sendMessage(8, { body: 'x' })).rejects.toMatchObject({
      status: 429,
      code: 'rate_limited',
    })
  })
})
