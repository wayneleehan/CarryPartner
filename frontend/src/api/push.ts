import type { PushApi } from './contracts'
import { pickImpl } from './mode'
import { pushHttp } from './http/push'
import { pushMock } from './mock/handlers/push'
import { pushSupabase } from './supabase/push'

const impl: PushApi = pickImpl({ mock: pushMock, http: pushHttp, supabase: pushSupabase })
export const { savePushSubscription, deletePushSubscription, getPushStatus } = impl
