import { computed, getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue'
import { getRecommendations } from '@/api/discover'
import { cancelInvitation, sendInvitation } from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { InvitationPurpose, UserCard } from '@/api/types'
import { useToastStore } from '@/stores/toast'

/** 推薦筆數（mock 上限 30，API 無 offset） */
export const MATCH_LIMIT = 30
/** 右滑後可復原的時間窗 */
export const UNDO_WINDOW_MS = 5000
/** session-local 略過名單（關分頁即清） */
export const SKIPPED_KEY = 'cp.match.skipped'
/** 與 InviteDialog 相同的預設訊息（刻意複製，不 import 私有值） */
export const DEFAULT_INVITE_MESSAGE = '嗨，我在嘎哩伴讀看到你，想和你交流看看！'

export type SwipeDirection = 'left' | 'right'

/** 以第一個 have／want 標籤的分類推導邀請目的 */
export function derivePurpose(card: UserCard): InvitationPurpose {
  const first = card.have_tags[0] ?? card.want_tags[0]
  switch (first?.category) {
    case 'course':
      return 'course'
    case 'skill':
      return 'skill'
    case 'interest':
    case 'sport':
    case 'language':
      return 'interest'
    default:
      return 'other'
  }
}

function readSkipped(): Set<number> {
  try {
    const raw = window.sessionStorage.getItem(SKIPPED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) return new Set(parsed.filter((n): n is number => typeof n === 'number'))
  } catch {
    /* storage 不可用或內容損毀：視為空 */
  }
  return new Set()
}

function writeSkipped(ids: Set<number>): void {
  try {
    window.sessionStorage.setItem(SKIPPED_KEY, JSON.stringify([...ids]))
  } catch {
    /* 無痕模式等：僅此頁面存活期內有效 */
  }
}

interface InviteEntry {
  card: UserCard
  seq: number
  invitationId: number | null
  /** 使用者已按復原（此後送出失敗不再跳錯誤 toast） */
  cancelled: boolean
  /** 'pending'：送出中或已成功；'restored'：失敗後卡片已回到佇列；'dropped'：409 靜默丟棄 */
  outcome: 'pending' | 'restored' | 'dropped'
  settled: Promise<void>
}

export interface UndoState {
  card: UserCard
  /** 每次右滑遞增；UndoBar 以它重啟倒數 */
  seq: number
}

export interface RestoredEvent {
  id: number
  /** 卡片原本飛出的方向，復原時從同一側彈回 */
  dir: SwipeDirection
  seq: number
}

export interface MatchDeckOptions {
  undoMs?: number
}

export function useMatchDeck(options: MatchDeckOptions = {}) {
  const undoMs = options.undoMs ?? UNDO_WINDOW_MS
  const toast = useToastStore()

  const cards = ref<UserCard[]>([])
  const skipped = ref<Set<number>>(readSkipped())
  /** 本次載入中已送出（或被丟棄）而不再顯示的卡片 */
  const hidden = ref<Set<number>>(new Set())
  const loading = ref(false)
  const error = ref<string | null>(null)
  const undoState = shallowRef<UndoState | null>(null)
  const restored = shallowRef<RestoredEvent | null>(null)
  const announcement = ref('')

  let active: InviteEntry | null = null
  let undoTimer: ReturnType<typeof setTimeout> | null = null
  let seq = 0
  let loadToken = 0

  const eligible = computed(() => cards.value.filter((c) => c.connection_status === 'none'))
  const queue = computed(() =>
    eligible.value.filter((c) => !skipped.value.has(c.id) && !hidden.value.has(c.id)),
  )
  const current = computed<UserCard | null>(() => queue.value[0] ?? null)
  const next = computed<UserCard | null>(() => queue.value[1] ?? null)
  const total = computed(() => eligible.value.length)
  /** 第幾位（1 起算） */
  const position = computed(() => Math.min(total.value - queue.value.length + 1, total.value))
  const skippedCount = computed(() => skipped.value.size)

  function clearUndo(): void {
    if (undoTimer !== null) {
      clearTimeout(undoTimer)
      undoTimer = null
    }
    active = null
    undoState.value = null
  }

  function announce(text: string): void {
    announcement.value = text
  }

  async function load(): Promise<void> {
    const token = ++loadToken
    loading.value = true
    error.value = null
    try {
      const list = await getRecommendations(MATCH_LIMIT)
      if (token !== loadToken) return
      cards.value = list
      hidden.value = new Set()
    } catch (err) {
      if (token !== loadToken) return
      error.value = err instanceof ApiError ? err.detail : '載入失敗，請稍後再試'
    } finally {
      if (token === loadToken) loading.value = false
    }
  }

  /** 空狀態「再看一次略過的人」：清空 skipped 後重新載入 */
  async function reviewSkipped(): Promise<void> {
    skipped.value = new Set()
    writeSkipped(skipped.value)
    clearUndo()
    await load()
  }

  function skip(card: UserCard | null = current.value): void {
    if (!card) return
    const ids = new Set(skipped.value)
    ids.add(card.id)
    skipped.value = ids
    writeSkipped(ids)
    announce(`已略過 ${card.nickname}`)
  }

  function restore(entry: InviteEntry): void {
    const ids = new Set(hidden.value)
    ids.delete(entry.card.id)
    hidden.value = ids
    restored.value = { id: entry.card.id, dir: 'right', seq: ++seq }
  }

  function onSendError(entry: InviteEntry, err: unknown): void {
    if (active === entry) clearUndo()
    if (err instanceof ApiError && (err.code === 'invitation_pending' || err.code === 'already_connected')) {
      entry.outcome = 'dropped'
      return
    }
    if (err instanceof ApiError && err.code === 'reverse_invitation_pending') {
      entry.outcome = 'dropped'
      toast.push({ text: `${entry.card.nickname} 已經邀請你，到右上角邀請查看`, kind: 'info' })
      return
    }
    entry.outcome = 'restored'
    restore(entry)
    if (!entry.cancelled) {
      toast.push({
        text: err instanceof ApiError ? err.detail : '邀請送出失敗，請稍後再試',
        kind: 'error',
      })
    }
  }

  /** 右滑／♥：樂觀移除，再非同步送出；之後 UNDO_WINDOW_MS 內可復原 */
  function invite(card: UserCard | null = current.value): void {
    if (!card) return
    // 新一次右滑讓上一個復原視窗失效（上一個邀請定案）
    clearUndo()

    const ids = new Set(hidden.value)
    ids.add(card.id)
    hidden.value = ids

    const entry: InviteEntry = {
      card,
      seq: ++seq,
      invitationId: null,
      cancelled: false,
      outcome: 'pending',
      settled: Promise.resolve(),
    }
    entry.settled = sendInvitation({
      receiver_id: card.id,
      purpose: derivePurpose(card),
      message: DEFAULT_INVITE_MESSAGE,
    }).then(
      (inv) => {
        entry.invitationId = inv.id
      },
      (err: unknown) => onSendError(entry, err),
    )

    active = entry
    undoState.value = { card, seq: entry.seq }
    undoTimer = setTimeout(() => {
      if (active === entry) clearUndo()
    }, undoMs)
    announce(`已送出邀請給 ${card.nickname}`)
  }

  /** 復原最近一次邀請；若送出尚未回應，等其 resolve 後再取消。回傳是否成功把卡片救回 */
  async function undo(): Promise<boolean> {
    const entry = active
    if (!entry) return false
    entry.cancelled = true
    clearUndo()
    await entry.settled
    if (entry.outcome === 'restored') return true // 送出本來就失敗，卡片已回來
    if (entry.outcome === 'dropped' || entry.invitationId === null) return false
    try {
      await cancelInvitation(entry.invitationId)
    } catch (err) {
      toast.push({
        text: err instanceof ApiError ? err.detail : '復原失敗，請稍後再試',
        kind: 'error',
      })
      return false
    }
    restore(entry)
    announce(`已收回對 ${entry.card.nickname} 的邀請`)
    return true
  }

  if (getCurrentScope()) onScopeDispose(clearUndo)

  return {
    cards,
    queue,
    current,
    next,
    total,
    position,
    skippedCount,
    loading,
    error,
    undoState,
    restored,
    announcement,
    load,
    reviewSkipped,
    skip,
    invite,
    undo,
  }
}
