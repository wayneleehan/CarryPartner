// Web Push 訂閱：對照 supabase/migrations/20261211001200_push.sql。
import type { PushApi } from '../contracts'
import type { PushStatus } from '../types'
import { callRpc } from './rpc'

export const pushSupabase: PushApi = {
  savePushSubscription: (b) =>
    callRpc<PushStatus>('api_save_push_subscription', {
      p_endpoint: b.endpoint,
      p_p256dh: b.p256dh,
      p_auth: b.auth,
      p_user_agent: b.user_agent ?? '',
    }),
  deletePushSubscription: (endpoint) => callRpc<PushStatus>('api_delete_push_subscription', { p_endpoint: endpoint }),
  getPushStatus: () => callRpc<PushStatus>('api_push_status'),
}
