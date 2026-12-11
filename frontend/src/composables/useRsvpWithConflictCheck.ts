import { computed } from 'vue'
import { rsvpEvent } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { EventSummary, RsvpOut, RsvpStatus } from '@/api/types'
import { RSVP_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import { useConflictConfirm } from './useConflictConfirm'

const ERROR_TEXT: Record<string, string> = {
  event_full: '活動已額滿',
  rsvp_closed: '報名已截止',
  host_must_attend: '主辦人必須保持參加',
}

/**
 * 活動報名流程（spec §11.3）：參加／不確定先查衝突，有衝突等使用者在 ConfirmDialog 確認；
 * 「不參加」不檢查。確認後呼叫 rsvpEvent；回應帶 conflicts 時以 toast 提醒。
 * 回傳 null 表示未報名（使用者取消或 API 錯誤，錯誤已以 toast 顯示）。
 */
export function useRsvpWithConflictCheck() {
  const conflict = useConflictConfirm({
    confirmText: '仍要報名',
    question: '仍要報名嗎？',
    cancelText: '再想想',
  })

  async function rsvp(event: EventSummary, status: RsvpStatus): Promise<RsvpOut | null> {
    if (status !== 'not_going') {
      const ok = await conflict.check(event.start_at, event.end_at, { exclude_event_id: event.id })
      if (!ok) return null
    }

    const toast = useToastStore()
    try {
      const out = await rsvpEvent(event.id, { status })
      if (out.conflicts.length > 0) {
        toast.push({ text: '報名完成，但這個活動與你的其他行程時間重疊', kind: 'info' })
      } else {
        toast.push({ text: `已設為「${RSVP_LABELS[status]}」`, kind: 'success' })
      }
      return out
    } catch (err) {
      const text =
        err instanceof ApiError
          ? (ERROR_TEXT[err.code] ?? err.detail)
          : '報名失敗，請稍後再試'
      toast.push({ text, kind: 'error' })
      return null
    }
  }

  return {
    rsvp,
    pendingConflicts: computed(() => conflict.state.items),
    dialogProps: conflict.dialogProps,
    confirmConflict: conflict.confirm,
    cancelConflict: conflict.cancel,
  }
}
