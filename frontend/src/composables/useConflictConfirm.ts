import { computed, reactive } from 'vue'
import { checkConflicts } from '@/api/calendar'
import type { CalendarItem } from '@/api/types'
import { formatTimeRange } from '@/utils/format'

/** 排除自己（活動或行事曆項目）後再查衝突；欄位名與 API query 相同。 */
export interface ConflictExclude {
  exclude_event_id?: number
  exclude_entry_id?: number
}

export interface ConflictConfirmOptions {
  /** 確認按鈕文字，預設「仍要繼續」 */
  confirmText?: string
  /** 對話框問句，預設「仍要繼續嗎？」 */
  question?: string
  /** 取消按鈕文字，預設「再想想」 */
  cancelText?: string
}

/**
 * 「先查衝突再確認」（spec §11.3，只提醒、不阻擋）。
 * 由使用它的元件自己渲染 `<ConfirmDialog v-bind="dialogProps" @confirm="confirm" @cancel="cancel" />`。
 * ConfirmDialog 沒有 slot，衝突清單以 message 文字（white-space: pre-line）呈現。
 */
export function useConflictConfirm(options: ConflictConfirmOptions = {}) {
  const confirmText = options.confirmText ?? '仍要繼續'
  const question = options.question ?? '仍要繼續嗎？'
  const cancelText = options.cancelText ?? '再想想'

  const state = reactive({
    open: false,
    items: [] as CalendarItem[],
  })
  let resolver: ((ok: boolean) => void) | null = null

  function settle(ok: boolean): void {
    const resolve = resolver
    resolver = null
    state.open = false
    resolve?.(ok)
  }

  /**
   * 回傳 true 表示可以繼續（無衝突，或使用者按確認）；false 表示使用者取消。
   * 查詢本身失敗時回傳 true：只提醒、不阻擋，最終仍以後端回應為準。
   */
  async function check(start_at: string, end_at: string, exclude: ConflictExclude = {}): Promise<boolean> {
    let items: CalendarItem[]
    try {
      items = await checkConflicts({ start_at, end_at, ...exclude })
    } catch {
      return true
    }
    if (items.length === 0) return true

    settle(false) // 先前尚未決定的確認視為取消
    state.items = items
    state.open = true
    return new Promise<boolean>((resolve) => {
      resolver = resolve
    })
  }

  const dialogProps = computed(() => ({
    open: state.open,
    title: '行程時間重疊',
    message: [
      '這個時段與你已安排的行程重疊：',
      ...state.items.map((it) => `• ${it.title}（${formatTimeRange(it.start_at, it.end_at)}）`),
      question,
    ].join('\n'),
    confirmText,
    cancelText,
  }))

  return {
    state,
    dialogProps,
    check,
    confirm: () => settle(true),
    cancel: () => settle(false),
  }
}
