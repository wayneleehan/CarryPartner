// Web Push 訂閱（mock）：只記錄狀態（記憶體內、重新整理即清空），不會真的發送通知。
// 規則同 supabase/migrations/20261211001200_push.sql：endpoint 須 https、同 endpoint 覆蓋、每人最多 10 筆（刪最舊）。
import type { PushApi } from '@/api/contracts'
import type { PushStatus } from '@/api/types'
import { requireMe } from '../context'
import { fail, read, write } from '../respond'

const MAX_PER_USER = 10
/** endpoint → 擁有者；Map 依插入順序，覆蓋時先刪再放以更新新舊順序。 */
const subs = new Map<string, number>()

function countOf(userId: number): PushStatus {
  let count = 0
  for (const owner of subs.values()) if (owner === userId) count++
  return { count }
}

/** 測試用：清空訂閱。 */
export function resetMockPush(): void {
  subs.clear()
}

export const pushMock: PushApi = {
  savePushSubscription: (b) =>
    write(() => {
      const me = requireMe()
      if (!/^https:\/\/\S+$/.test(b.endpoint) || b.endpoint.length > 1000 || !b.p256dh || !b.auth) {
        fail(422, 'validation_error', '輸入資料格式錯誤')
      }
      subs.delete(b.endpoint)
      subs.set(b.endpoint, me.id)
      const mine = [...subs.entries()].filter(([, owner]) => owner === me.id).map(([e]) => e)
      for (const e of mine.slice(0, Math.max(0, mine.length - MAX_PER_USER))) subs.delete(e)
      return countOf(me.id)
    }),

  deletePushSubscription: (endpoint) =>
    write(() => {
      const me = requireMe()
      if (subs.get(endpoint) === me.id) subs.delete(endpoint)
      return countOf(me.id)
    }),

  getPushStatus: () => read(() => countOf(requireMe().id)),
}
