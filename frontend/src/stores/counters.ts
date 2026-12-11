// 計數 store：Header 的待處理數字（spec §7.12、§12.7）。私訊未讀以 realtime store 為準。
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getCounters } from '@/api/calendar'
import type { Counters } from '@/api/types'

const EMPTY_COUNTERS: Counters = {
  unread_messages: 0,
  pending_invitations: 0,
  pending_community_invites: 0,
  pending_join_requests: 0,
}

export const useCountersStore = defineStore('counters', () => {
  const counters = ref<Counters>({ ...EMPTY_COUNTERS })
  // 登出（reset）時遞增；晚到的回應若世代不同就丟棄，避免登出後又寫入數字
  let generation = 0

  /** 失敗時忽略，保留上次的數字。 */
  async function refresh(): Promise<void> {
    const gen = generation
    try {
      const next = await getCounters()
      if (gen === generation) counters.value = next
    } catch {
      // 忽略
    }
  }

  function reset(): void {
    generation += 1
    counters.value = { ...EMPTY_COUNTERS }
  }

  return { counters, refresh, reset }
})
