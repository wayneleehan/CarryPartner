<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { listCommunityMessages, sendCommunityMessage } from '@/api/communityContent'
import type { CommunityMessage } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import { useAuthStore } from '@/stores/auth'
import { useRealtimeStore } from '@/stores/realtime'
import { useToastStore } from '@/stores/toast'
import CommunityMessageItem from '@/components/community-content/CommunityMessageItem.vue'
import CommunityMessageComposer from '@/components/community-content/CommunityMessageComposer.vue'
import { errorMessage } from '@/components/community-content/errorMessage'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

const PAGE_SIZE = 30
// 距離底部小於此像素視為「在底部附近」，收到新訊息時自動捲到底
const NEAR_BOTTOM_PX = 96

const { community } = useCommunityContext()
const auth = useAuthStore()
const realtime = useRealtimeStore()
const toast = useToastStore()

const communityId = computed(() => community.value?.id ?? null)
const isMember = computed(() => community.value?.my_role != null)

const messages = ref<CommunityMessage[]>([])
const hasMore = ref(false)
const loading = ref(false)
const loadError = ref('')
const loadingOlder = ref(false)
const draft = ref('')
const sending = ref(false)
const listEl = ref<HTMLElement | null>(null)
const composer = ref<{ focus: () => void } | null>(null)

/** 等待期間社群已切換時，丟棄舊社群的回應。 */
const isStale = (cid: number): boolean => communityId.value !== cid

/** 依 id 去重後合併並依 id 遞增排序；回傳本次新增的訊息。 */
function mergeMessages(incoming: CommunityMessage[]): CommunityMessage[] {
  const ids = new Set(messages.value.map((m) => m.id))
  const fresh: CommunityMessage[] = []
  for (const m of incoming) {
    if (ids.has(m.id)) continue
    ids.add(m.id)
    fresh.push(m)
  }
  if (fresh.length > 0) {
    messages.value = [...messages.value, ...fresh].sort((a, b) => a.id - b.id)
  }
  return fresh
}

function isNearBottom(): boolean {
  const el = listEl.value
  if (!el) return true
  return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
}

function scrollToBottom(): void {
  const el = listEl.value
  if (el) el.scrollTop = el.scrollHeight
}

async function loadLatest(): Promise<void> {
  const cid = communityId.value
  if (cid === null || !isMember.value) return
  loading.value = true
  loadError.value = ''
  try {
    const page = await listCommunityMessages(cid, { limit: PAGE_SIZE })
    if (isStale(cid)) return
    mergeMessages(page.items)
    hasMore.value = page.has_more
    // 先讓列表渲染出來（離開 loading 狀態），再捲到底
    loading.value = false
    await nextTick()
    scrollToBottom()
  } catch (err) {
    if (isStale(cid)) return
    loadError.value = errorMessage(err)
  } finally {
    if (!isStale(cid)) loading.value = false
  }
}

/** 斷線重連（resync）後補抓最新一頁；已有的訊息靠 id 去重，不重置列表。 */
async function refreshLatest(): Promise<void> {
  const cid = communityId.value
  if (cid === null || !isMember.value) return
  try {
    const page = await listCommunityMessages(cid, { limit: PAGE_SIZE })
    if (isStale(cid)) return
    const wasNearBottom = isNearBottom()
    const added = mergeMessages(page.items)
    if (added.length > 0 && wasNearBottom) {
      await nextTick()
      scrollToBottom()
    }
  } catch {
    // 忽略：下次 resync 或重新整理時再補
  }
}

async function loadOlder(): Promise<void> {
  const cid = communityId.value
  const first = messages.value[0]
  if (cid === null || !first || loadingOlder.value) return
  loadingOlder.value = true
  const el = listEl.value
  const prevHeight = el?.scrollHeight ?? 0
  try {
    const page = await listCommunityMessages(cid, { before_id: first.id, limit: PAGE_SIZE })
    if (isStale(cid)) return
    mergeMessages(page.items)
    hasMore.value = page.has_more
    await nextTick()
    // 保持使用者目前看的位置（新內容插在上方）
    if (el) el.scrollTop += el.scrollHeight - prevHeight
  } catch (err) {
    toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    loadingOlder.value = false
  }
}

async function send(): Promise<void> {
  const cid = communityId.value
  const body = draft.value.trim()
  if (cid === null || body.length === 0 || sending.value) return
  sending.value = true
  try {
    const msg = await sendCommunityMessage(cid, { body })
    if (isStale(cid)) return
    mergeMessages([msg])
    draft.value = ''
    await nextTick()
    scrollToBottom()
    composer.value?.focus()
  } catch (err) {
    toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    sending.value = false
  }
}

// 社群或成員身分改變時（例如剛加入）重新載入；切換社群時先清空舊訊息
watch(
  () => [communityId.value, isMember.value] as const,
  (next, prev) => {
    const [cid, member] = next
    if (!prev || cid !== prev[0]) {
      messages.value = []
      hasMore.value = false
    }
    if (cid !== null && member) void loadLatest()
  },
  { immediate: true },
)

let offMessage: (() => void) | null = null
let offResync: (() => void) | null = null

onMounted(() => {
  offMessage = realtime.on('community.message', ({ message }) => {
    if (communityId.value === null || message.community_id !== communityId.value) return
    const wasNearBottom = isNearBottom()
    const added = mergeMessages([message])
    if (added.length === 0) return
    if (wasNearBottom || message.sender.id === auth.me?.id) {
      void nextTick(scrollToBottom)
    }
  })
  offResync = realtime.on('resync', () => {
    void refreshLatest()
  })
})

onUnmounted(() => {
  offMessage?.()
  offResync?.()
  offMessage = null
  offResync = null
})
</script>

<template>
  <section class="discussion">
    <div v-if="!community" class="discussion__skeleton" aria-busy="true">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState
      v-else-if="!isMember"
      title="加入社群後才能查看"
      text="社群討論只開放給成員。"
    />

    <div v-else class="chat">
      <div v-if="loading" class="chat-skeleton" aria-busy="true">
        <Skeleton shape="avatar" />
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>

      <EmptyState v-else-if="loadError" title="無法載入討論" :text="loadError">
        <template #action>
          <PillButton variant="outline" size="sm" @click="loadLatest">重試</PillButton>
        </template>
      </EmptyState>

      <div v-else ref="listEl" class="chat-list" role="log" aria-label="社群討論">
        <div v-if="hasMore" class="chat-more">
          <PillButton variant="ghost" size="sm" :loading="loadingOlder" @click="loadOlder">
            載入更早訊息
          </PillButton>
        </div>

        <EmptyState
          v-if="messages.length === 0"
          title="還沒有討論"
          text="來說第一句話吧。"
        />

        <CommunityMessageItem
          v-for="m in messages"
          :key="m.id"
          :message="m"
          :mine="m.sender.id === auth.me?.id"
        />
      </div>

      <CommunityMessageComposer ref="composer" v-model="draft" :sending="sending" @send="send" />
    </div>
  </section>
</template>

<style scoped>
.discussion {
  padding-bottom: 24px;
}

.discussion__skeleton,
.chat-skeleton {
  display: grid;
  gap: 12px;
  padding: 16px 0;
}

.chat {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chat-list {
  display: flex;
  flex-direction: column;
  min-height: 320px;
  max-height: 60vh;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding-right: 4px;
}

.chat-more {
  display: flex;
  justify-content: center;
  padding: 8px 0;
}

@media (max-width: 640px) {
  .chat-list {
    min-height: 260px;
    max-height: 55vh;
  }
}
</style>
