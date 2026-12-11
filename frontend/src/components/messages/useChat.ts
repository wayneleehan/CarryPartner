// 私訊資料層（spec §7.7、§8.4、§8.5）。
// useConversationList：最近聊天列表，訂閱 dm.new／resync 更新最後訊息與未讀數。
// useChat：單一聊天室，載入最新一頁、游標往上載入、樂觀送出、dm.new 去重、resync 合併、進入即標記已讀。
// 兩者都必須在元件 setup 內呼叫（使用 onMounted／onUnmounted）。
import dayjs from 'dayjs'
import { onMounted, onUnmounted, ref } from 'vue'
import { listConversations, listMessages, markRead as markReadApi, sendMessage } from '@/api/messages'
import { ApiError } from '@/api/errors'
import type { Conversation, Message } from '@/api/types'
import { useRealtimeStore } from '@/stores/realtime'
import { useToastStore } from '@/stores/toast'

export const PAGE_SIZE = 30
export const MESSAGE_MAX = 2000

export interface ThreadItem {
  /** 穩定的前端 key：暫存訊息換成伺服器 id 時沿用，避免重新掛載而重播進場動畫。 */
  key: string
  msg: Message
  status: 'sent' | 'pending' | 'failed'
}

export function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const byTime = b.last_message.created_at.localeCompare(a.last_message.created_at)
    return byTime !== 0 ? byTime : b.last_message.id - a.last_message.id
  })
}

/** 訊息陣列：正數 id 依 id 遞增，暫存訊息（負數 id）排在最後、保留插入順序。 */
function sortItems(list: ThreadItem[]): ThreadItem[] {
  return list.sort((a, b) => {
    const aPending = a.msg.id < 0
    const bPending = b.msg.id < 0
    if (aPending || bPending) return aPending === bPending ? 0 : aPending ? 1 : -1
    return a.msg.id - b.msg.id
  })
}

function isPageVisible(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'visible'
}

function errorText(e: unknown): string {
  return e instanceof ApiError ? e.detail : '操作失敗，請稍後再試'
}

export function useConversationList(selfId: () => number, activePeerId: () => number | null) {
  const realtime = useRealtimeStore()
  const items = ref<Conversation[]>([])
  const loading = ref(false)
  const error = ref(false)
  /** 第一次載入結束（成功或失敗）後為 true；聊天室據此決定要不要自己抓對方資料。 */
  const ready = ref(false)
  let seq = 0
  const unsubs: Array<() => void> = []

  async function reload(): Promise<void> {
    const mine = ++seq
    loading.value = true
    try {
      const list = await listConversations()
      if (mine !== seq) return
      items.value = sortConversations(list)
      error.value = false
    } catch {
      if (mine === seq) error.value = true
    } finally {
      if (mine === seq) {
        loading.value = false
        ready.value = true
      }
    }
  }

  function onDmNew(data: { message: Message }): void {
    const m = data.message
    const me = selfId()
    const peerId = m.sender_id === me ? m.receiver_id : m.sender_id
    const current = items.value.find((c) => c.peer.id === peerId)
    // 列表裡沒有這位對象（第一次私訊）：整份重抓，拿到完整的 peer 資料
    if (!current) {
      void reload()
      return
    }
    // 已經套用過的訊息（重複推播）或較舊的訊息：忽略
    if (m.id <= current.last_message.id) return

    const incoming = m.sender_id !== me
    const viewing = incoming && activePeerId() === peerId && isPageVisible()
    let unread = current.unread_count
    if (incoming) unread = viewing ? 0 : unread + 1
    const next: Conversation = { ...current, last_message: m, unread_count: unread }
    items.value = sortConversations([next, ...items.value.filter((c) => c !== current)])
  }

  /** 聊天室已讀後呼叫，把該對象的未讀數歸零。 */
  function clearUnread(peerId: number): void {
    items.value = items.value.map((c) =>
      c.peer.id === peerId && c.unread_count !== 0 ? { ...c, unread_count: 0 } : c,
    )
  }

  onMounted(() => {
    unsubs.push(
      realtime.on('dm.new', onDmNew),
      realtime.on('resync', () => {
        void reload()
      }),
    )
    void reload()
  })

  onUnmounted(() => {
    seq += 1
    unsubs.splice(0).forEach((off) => off())
  })

  return { items, loading, error, ready, reload, clearUnread }
}

export function useChat(
  peerId: number,
  opts: { selfId: () => number; onRead?: () => void },
) {
  const realtime = useRealtimeStore()
  const toast = useToastStore()
  const items = ref<ThreadItem[]>([])
  const loading = ref(true)
  const loadError = ref(false)
  const notFound = ref(false)
  const hasMore = ref(false)
  const loadingOlder = ref(false)
  let tempSeq = 0
  let initialized = false
  let alive = true
  const unsubs: Array<() => void> = []

  function inThread(m: Message): boolean {
    const me = opts.selfId()
    return (
      (m.sender_id === peerId && m.receiver_id === me) ||
      (m.sender_id === me && m.receiver_id === peerId)
    )
  }

  /** 併入伺服器訊息，以 id 去重。 */
  function mergeIn(messages: Message[]): void {
    const known = new Set(items.value.map((i) => i.msg.id))
    const fresh: ThreadItem[] = messages
      .filter((m) => !known.has(m.id))
      .map((msg) => ({ key: `s${msg.id}`, msg, status: 'sent' as const }))
    if (fresh.length > 0) items.value = sortItems([...items.value, ...fresh])
  }

  function setStatus(tempId: number, status: ThreadItem['status']): void {
    items.value = items.value.map((i) => (i.msg.id === tempId ? { ...i, status } : i))
  }

  function hasUnreadIncoming(): boolean {
    const me = opts.selfId()
    return items.value.some(
      (i) => i.msg.sender_id === peerId && i.msg.receiver_id === me && i.msg.read_at === null,
    )
  }

  async function markThreadRead(): Promise<void> {
    if (!alive) return
    try {
      const out = await markReadApi(peerId)
      if (!alive) return
      realtime.unreadTotal = out.total
      const now = dayjs().format('YYYY-MM-DDTHH:mm:ss')
      items.value = items.value.map((i) =>
        i.msg.sender_id === peerId && i.msg.read_at === null
          ? { ...i, msg: { ...i.msg, read_at: now } }
          : i,
      )
      opts.onRead?.()
    } catch {
      // 忽略：下一則收到的訊息或頁面重新可見時會再標記
    }
  }

  function markReadIfNeeded(): void {
    if (isPageVisible() && hasUnreadIncoming()) void markThreadRead()
  }

  /** 載入（或 resync 重抓）最新一頁，與既有訊息合併去重。 */
  async function loadLatest(): Promise<void> {
    loading.value = true
    try {
      const page = await listMessages(peerId, { limit: PAGE_SIZE })
      if (!alive) return
      mergeIn(page.items)
      if (!initialized) {
        hasMore.value = page.has_more
        initialized = true
      }
      loadError.value = false
      notFound.value = false
    } catch (e) {
      if (!alive) return
      if (e instanceof ApiError && e.status === 404) notFound.value = true
      else loadError.value = true
    } finally {
      if (alive) loading.value = false
    }
    if (alive) markReadIfNeeded()
  }

  /** 往上捲到頂時呼叫：以最舊的已確認訊息為游標載入更早的一頁。 */
  async function loadOlder(): Promise<void> {
    if (!hasMore.value || loadingOlder.value) return
    const oldest = items.value.find((i) => i.msg.id > 0)
    if (!oldest) return
    loadingOlder.value = true
    try {
      const page = await listMessages(peerId, { before_id: oldest.msg.id, limit: PAGE_SIZE })
      if (!alive) return
      mergeIn(page.items)
      hasMore.value = page.has_more
    } catch (e) {
      if (alive) toast.push({ text: errorText(e), kind: 'error' })
    } finally {
      if (alive) loadingOlder.value = false
    }
  }

  async function transmit(tempId: number, body: string): Promise<void> {
    setStatus(tempId, 'pending')
    try {
      const saved = await sendMessage(peerId, { body })
      if (!alive) return
      // dm.new 可能比 POST 的回應先到，此時已經有同一則訊息，只要移除暫存
      const alreadyHere = items.value.some((i) => i.msg.id === saved.id)
      if (alreadyHere) {
        items.value = items.value.filter((i) => i.msg.id !== tempId)
      } else {
        // 原地取代，沿用暫存的 key
        items.value = sortItems(
          items.value.map((i) => (i.msg.id === tempId ? { key: i.key, msg: saved, status: 'sent' as const } : i)),
        )
      }
    } catch (e) {
      if (!alive) return
      setStatus(tempId, 'failed')
      toast.push({ text: errorText(e), kind: 'error' })
    }
  }

  /** 樂觀送出：先插入負數 id 的暫存訊息，成功後以伺服器訊息取代。 */
  async function send(body: string): Promise<void> {
    const text = body.trim()
    if (!text || text.length > MESSAGE_MAX) return
    tempSeq += 1
    const tempId = -tempSeq
    const pending: Message = {
      id: tempId,
      sender_id: opts.selfId(),
      receiver_id: peerId,
      body: text,
      created_at: dayjs().format('YYYY-MM-DDTHH:mm:ss'),
      read_at: null,
    }
    items.value = sortItems([...items.value, { key: `c${tempId}`, msg: pending, status: 'pending' }])
    await transmit(tempId, text)
  }

  function retry(tempId: number): void {
    const item = items.value.find((i) => i.msg.id === tempId)
    if (item && item.status === 'failed') void transmit(tempId, item.msg.body)
  }

  function onDmNew(data: { message: Message }): void {
    const m = data.message
    if (!inThread(m)) return
    const me = opts.selfId()
    if (m.sender_id === me && !items.value.some((i) => i.msg.id === m.id)) {
      // 自己在別的分頁送出，或本頁 POST 還沒回來：若有同內容的暫存訊息就直接取代
      const idx = items.value.findIndex(
        (i) => i.status === 'pending' && i.msg.id < 0 && i.msg.body === m.body,
      )
      if (idx !== -1) {
        const next = items.value.slice()
        next[idx] = { key: next[idx].key, msg: m, status: 'sent' }
        items.value = sortItems(next)
        return
      }
    }
    mergeIn([m])
    if (m.sender_id !== me) markReadIfNeeded()
  }

  function onVisibilityChange(): void {
    if (isPageVisible()) markReadIfNeeded()
  }

  onMounted(() => {
    unsubs.push(
      realtime.on('dm.new', onDmNew),
      realtime.on('resync', () => {
        void loadLatest()
      }),
    )
    document.addEventListener('visibilitychange', onVisibilityChange)
    void loadLatest()
  })

  onUnmounted(() => {
    alive = false
    unsubs.splice(0).forEach((off) => off())
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return {
    items,
    loading,
    loadError,
    notFound,
    hasMore,
    loadingOlder,
    reload: loadLatest,
    loadOlder,
    send,
    retry,
  }
}
