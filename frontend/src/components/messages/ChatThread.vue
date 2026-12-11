<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import dayjs from 'dayjs'
import { PhCaretLeft } from '@phosphor-icons/vue'
import { getProfile } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { Conversation, Profile, UserSummary } from '@/api/types'
import { weekdayZh } from '@/utils/format'
import { linkify } from '@/utils/linkify'
import Avatar from '@/components/ui/Avatar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import UserMenuActions from '@/components/domain/UserMenuActions.vue'
import ChatComposer from './ChatComposer.vue'
import { useChat, type ThreadItem } from './useChat'

const NEAR_BOTTOM_PX = 80
const NEAR_TOP_PX = 80
const NO_LINK_REASON = '你們目前沒有連結，無法傳送訊息'
const BLOCKED_REASON = '你已封鎖這位同學，解除封鎖後才能傳送訊息'

const props = defineProps<{
  peerId: number
  selfId: number
  /** 對話列表中找到的同一對象；沒有對話時為 null。 */
  conversation: Conversation | null
  /** 對話列表第一次載入已結束。 */
  listReady: boolean
}>()

const emit = defineEmits<{ read: [peerId: number] }>()

// ===== 對方資料與 can_send =====
// 列表中有這位對象 → 直接用列表的 peer 與 can_send，並另外抓一次 getProfile 取得封鎖狀態（失敗則忽略）。
// 只有沒有對話時才 getProfile 當作主要資料來源（404 → 無法對話）。
const peer = ref<UserSummary | null>(null)
const isBlocked = ref(false)
/** getProfile 的 connection.status === 'connected'；null 表示尚未知道（抓不到 profile）。 */
const connected = ref<boolean | null>(null)
const conversationCanSend = ref(false)
const peerMissing = ref(false)
const peerLoadFailed = ref(false)
let blockStateLoaded = false

const canSend = computed(
  () => !isBlocked.value && (connected.value ?? conversationCanSend.value),
)

function applyProfile(p: Profile): void {
  if (!peer.value) peer.value = p
  isBlocked.value = p.is_blocked_by_me
  connected.value = p.connection.status === 'connected'
  blockStateLoaded = true
}

/** 有對話時：只為了封鎖狀態與連結狀態抓 profile，錯誤一律忽略。 */
async function loadBlockState(): Promise<void> {
  try {
    applyProfile(await getProfile(props.peerId))
  } catch {
    connected.value = null
  }
}

function applyConversation(c: Conversation): void {
  peer.value = c.peer
  conversationCanSend.value = c.can_send
  peerMissing.value = false
  peerLoadFailed.value = false
  if (!blockStateLoaded) void loadBlockState()
}

/** 沒有對話時：profile 就是主要資料來源。 */
async function loadProfile(): Promise<void> {
  peerLoadFailed.value = false
  try {
    applyProfile(await getProfile(props.peerId))
    peerMissing.value = false
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) peerMissing.value = true
    else peerLoadFailed.value = true
  }
}

function onBlockChanged(blocked: boolean): void {
  // 立即反映在輸入框；再抓一次 profile 校正連結狀態
  isBlocked.value = blocked
  void loadBlockState()
}

watch(
  () => props.conversation,
  (c) => {
    if (c) applyConversation(c)
  },
  { immediate: true },
)

watch(
  () => props.listReady,
  (ready) => {
    if (ready && !props.conversation) void loadProfile()
  },
  { immediate: true },
)

// ===== 訊息 =====
const chat = useChat(props.peerId, {
  selfId: () => props.selfId,
  onRead: () => emit('read', props.peerId),
})

interface Row {
  key: string
  id: number
  mine: boolean
  html: string
  time: string
  dayLabel: string | null
  status: ThreadItem['status']
  read: boolean
}

const rows = computed<Row[]>(() => {
  const out: Row[] = []
  let prevDay = ''
  for (const { key, msg, status } of chat.items.value) {
    const d = dayjs(msg.created_at)
    const day = d.format('YYYY-MM-DD')
    out.push({
      key,
      id: msg.id,
      mine: msg.sender_id === props.selfId,
      html: linkify(msg.body),
      time: d.format('HH:mm'),
      dayLabel: day === prevDay ? null : `${d.month() + 1}/${d.date()}（週${weekdayZh(d.toDate())}）`,
      status,
      read: msg.read_at !== null,
    })
    prevDay = day
  }
  return out
})

const notice = computed(() => (peerMissing.value || chat.notFound.value ? 'missing' : null))
const composerReason = computed(() => {
  if (!peer.value || canSend.value) return ''
  return isBlocked.value ? BLOCKED_REASON : NO_LINK_REASON
})
const composerDisabled = computed(() => !peer.value || !canSend.value)

// ===== 捲動 =====
const scroller = ref<HTMLElement | null>(null)
// 只有原本就在底部附近時才自動捲到底；往上翻舊訊息時不打擾
const atBottom = ref(true)

function scrollToBottom(): void {
  const el = scroller.value
  if (el) el.scrollTop = el.scrollHeight
  atBottom.value = true
}

async function loadOlderKeepPosition(): Promise<void> {
  const el = scroller.value
  if (!el || !chat.hasMore.value || chat.loadingOlder.value) return
  const before = el.scrollHeight
  const top = el.scrollTop
  await chat.loadOlder()
  await nextTick()
  // 新的舊訊息插在上方：把捲動位置往下補回增加的高度，畫面不跳動
  el.scrollTop = top + (el.scrollHeight - before)
}

function onScroll(): void {
  const el = scroller.value
  if (!el) return
  atBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
  if (el.scrollTop < NEAR_TOP_PX) void loadOlderKeepPosition()
}

watch(
  () => rows.value.length,
  async () => {
    await nextTick()
    if (atBottom.value) scrollToBottom()
  },
)

function onSend(body: string): void {
  atBottom.value = true
  void chat.send(body)
}

function retryPeer(): void {
  void loadProfile()
}
</script>

<template>
  <section class="thread">
    <EmptyState
      v-if="notice === 'missing'"
      class="thread__empty"
      title="無法與這位同學對話"
    />

    <template v-else>
      <header class="thread__head">
        <RouterLink class="thread__back" :to="{ name: 'messages' }" aria-label="返回列表">
          <PhCaretLeft :size="24" aria-hidden="true" />
        </RouterLink>

        <template v-if="peer">
          <RouterLink
            class="thread__peer"
            :to="{ name: 'user-profile', params: { id: peer.id } }"
          >
            <Avatar :src="peer.avatar_url" :name="peer.nickname" :size="40" />
            <span class="thread__peer-text">
              <span class="thread__name">{{ peer.nickname }}</span>
              <span class="thread__sub">{{ [peer.school, peer.department].filter(Boolean).join(' ') }}</span>
            </span>
          </RouterLink>
          <UserMenuActions :user="peer" :is-blocked="isBlocked" @changed="onBlockChanged" />
        </template>
        <div v-else-if="peerLoadFailed" class="thread__head-error">
          <span>無法載入對方資料</span>
          <PillButton size="sm" @click="retryPeer">重試</PillButton>
        </div>
        <Skeleton v-else shape="line" class="thread__head-skeleton" />
      </header>

      <div
        ref="scroller"
        class="thread__messages"
        role="log"
        aria-live="polite"
        aria-label="訊息"
        @scroll.passive="onScroll"
      >
        <p v-if="chat.loadingOlder.value" class="thread__older">載入更早的訊息…</p>

        <div v-if="chat.loading.value && rows.length === 0" class="thread__skeletons" aria-hidden="true">
          <Skeleton shape="line" />
          <Skeleton shape="line" />
          <Skeleton shape="line" />
        </div>

        <EmptyState
          v-else-if="chat.loadError.value && rows.length === 0"
          title="訊息載入失敗"
        >
          <template #action>
            <PillButton size="sm" @click="chat.reload">重試</PillButton>
          </template>
        </EmptyState>

        <EmptyState v-else-if="rows.length === 0" title="還沒有訊息" text="打聲招呼吧" />

        <TransitionGroup v-else name="msg" tag="ol" class="thread__list">
          <li
            v-for="row in rows"
            :key="row.key"
            class="msg"
            :class="{ 'is-mine': row.mine }"
          >
            <p v-if="row.dayLabel" class="msg__day">{{ row.dayLabel }}</p>
            <div
              class="msg__bubble"
              :class="{ 'is-pending': row.status === 'pending', 'is-failed': row.status === 'failed' }"
              v-html="row.html"
            />
            <p class="msg__meta">
              <span>{{ row.time }}</span>
              <span v-if="row.mine && row.read"> · 已讀</span>
              <span v-if="row.status === 'pending'"> · 傳送中</span>
              <template v-if="row.status === 'failed'">
                <span> · 傳送失敗</span>
                <button type="button" class="msg__retry" @click="chat.retry(row.id)">重試</button>
              </template>
            </p>
          </li>
        </TransitionGroup>
      </div>

      <ChatComposer
        :disabled="composerDisabled"
        :disabled-reason="composerReason"
        @send="onSend"
      />
    </template>
  </section>
</template>

<style scoped>
.thread {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  min-width: 0;
}

.thread__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
}

.thread__head {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 64px;
  padding-block: var(--sp-2);
  border-bottom: 1px solid var(--line);
}

.thread__back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  margin-left: -10px;
  color: var(--ink);
  border-radius: var(--r-pill);
}

.thread__peer {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  color: var(--ink);
  text-decoration: none;
}

@media (hover: hover) and (pointer: fine) {
  .thread__peer:hover .thread__name {
    text-decoration: underline;
  }
}

.thread__peer-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.thread__name {
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thread__sub {
  font-size: var(--fs-small);
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.thread__head-error,
.thread__head-skeleton {
  flex: 1;
  min-width: 0;
}

.thread__head-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.thread__messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-block: 16px;
}

.thread__older {
  margin: 0 0 12px;
  text-align: center;
  font-size: var(--fs-small);
  color: var(--muted);
}

.thread__skeletons {
  display: grid;
  gap: 16px;
  padding-block: 24px;
}

.thread__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.msg {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-block: 6px;
}

.msg.is-mine {
  align-items: flex-end;
}

.msg__day {
  align-self: stretch;
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 16px 0 8px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.msg__day::before,
.msg__day::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}

.msg__bubble {
  max-width: min(80%, 520px);
  padding: 10px var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  border-end-start-radius: var(--r-xs);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-body);
  line-height: var(--lh-tight);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  text-align: left;
}

.msg__bubble :deep(a) {
  color: var(--accent-ink);
  text-decoration: underline;
}

.msg.is-mine .msg__bubble {
  border-color: var(--accent-line);
  border-end-start-radius: var(--r-lg);
  border-end-end-radius: var(--r-xs);
  background: var(--accent);
  color: var(--ink);
}

.msg.is-mine .msg__bubble :deep(a) {
  color: var(--ink);
}

.msg__bubble.is-pending {
  opacity: 0.6;
}

.msg__bubble.is-failed {
  border-color: var(--danger);
}

.msg__meta {
  margin: 4px 0 0;
  font-size: var(--fs-xs);
  color: var(--muted);
}

.msg__retry {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent-ink);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
  min-height: 44px;
  vertical-align: middle;
}

/* 新訊息：opacity＋translateY 6px，200ms（spec §12.6） */
.msg-enter-active {
  transition: opacity 200ms var(--ease-out), transform 200ms var(--ease-out);
}

.msg-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

@media (prefers-reduced-motion: reduce) {
  .msg-enter-active {
    transition: none;
  }
}

@media (min-width: 768px) {
  .thread__back {
    display: none;
  }
}
</style>
