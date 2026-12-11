import { beforeEach, describe, expect, it, vi } from 'vitest'
import { pushSupabase } from './push'
import { callRpc } from './rpc'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

describe('pushSupabase', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset().mockResolvedValue({ count: 1 })
  })

  it('savePushSubscription → api_save_push_subscription；user_agent 預設空字串', async () => {
    await expect(pushSupabase.savePushSubscription({ endpoint: 'https://e', p256dh: 'k', auth: 'a' })).resolves.toEqual({ count: 1 })
    expect(callRpc).toHaveBeenCalledWith('api_save_push_subscription', { p_endpoint: 'https://e', p_p256dh: 'k', p_auth: 'a', p_user_agent: '' })
    await pushSupabase.savePushSubscription({ endpoint: 'https://e', p256dh: 'k', auth: 'a', user_agent: 'UA' })
    expect(callRpc).toHaveBeenLastCalledWith('api_save_push_subscription', expect.objectContaining({ p_user_agent: 'UA' }))
  })

  it('deletePushSubscription → api_delete_push_subscription', async () => {
    await pushSupabase.deletePushSubscription('https://e')
    expect(callRpc).toHaveBeenCalledWith('api_delete_push_subscription', { p_endpoint: 'https://e' })
  })

  it('getPushStatus → api_push_status', async () => {
    await expect(pushSupabase.getPushStatus()).resolves.toEqual({ count: 1 })
    expect(callRpc).toHaveBeenCalledWith('api_push_status')
  })
})
