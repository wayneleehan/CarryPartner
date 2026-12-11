<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  acceptInvitation,
  cancelInvitation,
  declineInvitation,
  listConnections,
  listInvitations,
  removeConnection,
} from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { AcceptOut, Connection, Invitation } from '@/api/types'
import { useCountersStore } from '@/stores/counters'
import { useToastStore } from '@/stores/toast'
import Tabs from '@/components/ui/Tabs.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ConnectionRow from '@/components/connections/ConnectionRow.vue'
import InvitationRow from '@/components/connections/InvitationRow.vue'

type TabKey = 'connections' | 'received' | 'sent'
type LoadStatus = 'loading' | 'ready' | 'error'
interface ListState<T> {
  status: LoadStatus
  items: T[]
  error: string
}
type PendingAction =
  | { kind: 'decline'; invitation: Invitation }
  | { kind: 'cancel'; invitation: Invitation }
  | { kind: 'unlink'; connection: Connection }

const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const counters = useCountersStore()

const connList = reactive<ListState<Connection>>({ status: 'loading', items: [], error: '' })
const recvList = reactive<ListState<Invitation>>({ status: 'loading', items: [], error: '' })
const sentList = reactive<ListState<Invitation>>({ status: 'loading', items: [], error: '' })

// 未篩選時的連結總數（分頁數字用；搜尋時列表變少，數字不跟著變）
const connTotal = ref<number | null>(null)
const keyword = ref('')
const appliedQ = ref('')
const lastAccepted = ref<AcceptOut | null>(null)
const busyInvIds = reactive(new Set<number>())
const pending = ref<PendingAction | null>(null)
// 對話框文案來源：關閉動畫期間 pending 已是 null，保留最後一次的動作才不會閃成空白
const dialogAction = ref<PendingAction | null>(null)

const TAB_KEYS: TabKey[] = ['connections', 'received', 'sent']
const activeTab = computed<TabKey>(() => {
  const value = route.query.tab
  return TAB_KEYS.find((key) => key === value) ?? 'connections'
})

const tabItems = computed(() => [
  {
    key: 'connections',
    label: '連結',
    count: connTotal.value ?? undefined,
  },
  {
    key: 'received',
    label: '收到的邀請',
    count: recvList.status === 'ready' ? recvList.items.length : undefined,
  },
  {
    key: 'sent',
    label: '送出的邀請',
    count: sentList.status === 'ready' ? sentList.items.length : undefined,
  },
])

const confirmCopy = computed(() => {
  const p = dialogAction.value
  if (!p) return { title: '', message: '', confirmText: '確定' }
  if (p.kind === 'decline') {
    return {
      title: '拒絕邀請',
      message: `確定拒絕 ${p.invitation.sender.nickname} 的交流邀請？`,
      confirmText: '拒絕',
    }
  }
  if (p.kind === 'cancel') {
    return {
      title: '取消邀請',
      message: `確定取消送給 ${p.invitation.receiver.nickname} 的邀請？`,
      confirmText: '取消邀請',
    }
  }
  return {
    title: '解除連結',
    message: `確定解除與 ${p.connection.user.nickname} 的連結？解除後將無法傳送私訊，歷史訊息會保留，之後仍可重新邀請。`,
    confirmText: '解除連結',
  }
})

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.detail : '連線發生問題，請稍後再試'
}

// 每個列表各自的請求序號：較晚發出的請求才能寫入結果，避免舊回應覆蓋新資料
let connSeq = 0
const invSeq = { received: 0, sent: 0 }

async function loadConnections(q: string): Promise<void> {
  const seq = ++connSeq
  connList.status = 'loading'
  connList.error = ''
  try {
    const items = await listConnections(q || undefined)
    if (seq !== connSeq) return
    connList.items = items
    connList.status = 'ready'
    if (!q) connTotal.value = items.length
  } catch (err) {
    if (seq !== connSeq) return
    connList.status = 'error'
    connList.error = errorMessage(err)
  }
}

async function loadInvitations(box: 'received' | 'sent'): Promise<void> {
  const list = box === 'received' ? recvList : sentList
  const seq = ++invSeq[box]
  list.status = 'loading'
  list.error = ''
  try {
    const items = await listInvitations({ box, status: 'pending' })
    if (seq !== invSeq[box]) return
    list.items = items
    list.status = 'ready'
  } catch (err) {
    if (seq !== invSeq[box]) return
    list.status = 'error'
    list.error = errorMessage(err)
  }
}

function onSearch(): void {
  appliedQ.value = keyword.value.trim()
  void loadConnections(appliedQ.value)
}

function selectTab(key: string): void {
  lastAccepted.value = null
  void router.replace({ query: { ...route.query, tab: key } })
}

// 動作失敗：顯示錯誤；若邀請已不是 pending（別處已處理），重新抓取兩個邀請列表
function handleActionError(err: unknown): void {
  toast.push({ text: errorMessage(err), kind: 'error' })
  if (err instanceof ApiError && err.code === 'invitation_not_pending') {
    void loadInvitations('received')
    void loadInvitations('sent')
  }
}

async function acceptInv(invitation: Invitation): Promise<void> {
  busyInvIds.add(invitation.id)
  try {
    const out = await acceptInvitation(invitation.id)
    recvList.items = recvList.items.filter((i) => i.id !== invitation.id)
    // 總數不受搜尋影響，一律加一
    connTotal.value = (connTotal.value ?? 0) + 1
    if (appliedQ.value) {
      // 搜尋中：新連結不一定符合關鍵字，重抓而不是硬塞進列表
      void loadConnections(appliedQ.value)
    } else {
      connList.items = [out.connection, ...connList.items.filter((c) => c.id !== out.connection.id)]
    }
    lastAccepted.value = out
    toast.push({ text: `已與 ${out.connection.user.nickname} 建立連結`, kind: 'success' })
  } catch (err) {
    handleActionError(err)
  } finally {
    busyInvIds.delete(invitation.id)
    void counters.refresh()
  }
}

async function declineInv(invitation: Invitation): Promise<void> {
  busyInvIds.add(invitation.id)
  try {
    await declineInvitation(invitation.id)
    recvList.items = recvList.items.filter((i) => i.id !== invitation.id)
    toast.push({ text: `已拒絕 ${invitation.sender.nickname} 的邀請` })
  } catch (err) {
    handleActionError(err)
  } finally {
    busyInvIds.delete(invitation.id)
    void counters.refresh()
  }
}

async function cancelInv(invitation: Invitation): Promise<void> {
  busyInvIds.add(invitation.id)
  try {
    await cancelInvitation(invitation.id)
    sentList.items = sentList.items.filter((i) => i.id !== invitation.id)
    toast.push({ text: '已取消邀請' })
  } catch (err) {
    handleActionError(err)
  } finally {
    busyInvIds.delete(invitation.id)
    void counters.refresh()
  }
}

async function unlinkConn(connection: Connection): Promise<void> {
  try {
    await removeConnection(connection.id)
    connList.items = connList.items.filter((c) => c.id !== connection.id)
    if (connTotal.value !== null) connTotal.value = Math.max(0, connTotal.value - 1)
    if (lastAccepted.value?.connection.id === connection.id) lastAccepted.value = null
    toast.push({ text: `已解除與 ${connection.user.nickname} 的連結` })
  } catch (err) {
    toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    void counters.refresh()
  }
}

// 破壞性動作一律先經 ConfirmDialog
function ask(action: PendingAction): void {
  pending.value = action
  dialogAction.value = action
}
function askDecline(invitation: Invitation): void {
  ask({ kind: 'decline', invitation })
}
function askCancel(invitation: Invitation): void {
  ask({ kind: 'cancel', invitation })
}
function askUnlink(connection: Connection): void {
  ask({ kind: 'unlink', connection })
}

function runPending(): void {
  const action = pending.value
  pending.value = null
  if (!action) return
  if (action.kind === 'decline') void declineInv(action.invitation)
  else if (action.kind === 'cancel') void cancelInv(action.invitation)
  else void unlinkConn(action.connection)
}

onMounted(() => {
  void loadConnections('')
  void loadInvitations('received')
  void loadInvitations('sent')
})
</script>

<template>
  <section class="connections">
    <header class="connections__head">
      <h1 class="h1 connections__title">我的連結</h1>
    </header>

    <Tabs
      class="connections__tabs"
      variant="segmented"
      aria-label="我的連結分頁"
      :tabs="tabItems"
      :model-value="activeTab"
      @update:model-value="selectTab"
    />

    <div v-if="lastAccepted && activeTab === 'received'" class="notice" role="status">
      <p class="notice__text">
        已與 <strong>{{ lastAccepted.connection.user.nickname }}</strong> 建立連結，現在可以開始私訊。
      </p>
      <div class="notice__actions">
        <PillButton
          size="sm"
          variant="solid"
          :to="{ name: 'chat', params: { peerId: lastAccepted.connection.user.id } }"
        >
          開始私訊
        </PillButton>
        <PillButton size="sm" variant="ghost" @click="lastAccepted = null">關閉</PillButton>
      </div>
    </div>

    <!-- 我的連結 -->
    <div v-if="activeTab === 'connections'" class="connections__panel">
      <SearchInput v-model="keyword" class="connections__search" placeholder="搜尋暱稱或帳號" @submit="onSearch" />

      <div
        v-if="connList.status === 'loading'"
        class="connections__skeleton"
        role="status"
        aria-busy="true"
        aria-label="載入中"
      >
        <Skeleton shape="line" />
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>

      <div v-else-if="connList.status === 'error'" class="state" role="alert">
        <p class="state__text">{{ connList.error }}</p>
        <PillButton size="sm" @click="loadConnections(appliedQ)">重試</PillButton>
      </div>

      <EmptyState
        v-else-if="connList.items.length === 0"
        :emoji="appliedQ ? 'no-results' : 'no-invitations'"
        :title="appliedQ ? `找不到符合「${appliedQ}」的連結` : '還沒有連結'"
        :text="appliedQ ? '換個關鍵字試試看。' : '到配對頁找找想一起學習的同學，送出交流邀請吧。'"
      >
        <template v-if="!appliedQ" #action>
          <PillButton size="sm" to="/match">前往配對</PillButton>
        </template>
      </EmptyState>

      <ul v-else class="connections__list">
        <li v-for="connection in connList.items" :key="connection.id">
          <ConnectionRow :connection="connection" @unlink="askUnlink" />
        </li>
      </ul>
    </div>

    <!-- 收到的邀請 -->
    <div v-else-if="activeTab === 'received'" class="connections__panel">
      <div
        v-if="recvList.status === 'loading'"
        class="connections__skeleton"
        role="status"
        aria-busy="true"
        aria-label="載入中"
      >
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>

      <div v-else-if="recvList.status === 'error'" class="state" role="alert">
        <p class="state__text">{{ recvList.error }}</p>
        <PillButton size="sm" @click="loadInvitations('received')">重試</PillButton>
      </div>

      <EmptyState
        v-else-if="recvList.items.length === 0"
        emoji="no-invitations"
        title="目前沒有待回覆的邀請"
        text="有同學邀請你交流時，會顯示在這裡。"
      />

      <ul v-else class="connections__list">
        <li v-for="invitation in recvList.items" :key="invitation.id">
          <InvitationRow
            :invitation="invitation"
            mode="received"
            :busy="busyInvIds.has(invitation.id)"
            @accept="acceptInv"
            @decline="askDecline"
          />
        </li>
      </ul>
    </div>

    <!-- 送出的邀請 -->
    <div v-else class="connections__panel">
      <div
        v-if="sentList.status === 'loading'"
        class="connections__skeleton"
        role="status"
        aria-busy="true"
        aria-label="載入中"
      >
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>

      <div v-else-if="sentList.status === 'error'" class="state" role="alert">
        <p class="state__text">{{ sentList.error }}</p>
        <PillButton size="sm" @click="loadInvitations('sent')">重試</PillButton>
      </div>

      <EmptyState
        v-else-if="sentList.items.length === 0"
        emoji="invite-sent"
        title="你還沒有待回覆的送出邀請"
        text="在同學的 Profile 按「送出交流邀請」，對方回覆前會顯示在這裡。"
      />

      <ul v-else class="connections__list">
        <li v-for="invitation in sentList.items" :key="invitation.id">
          <InvitationRow
            :invitation="invitation"
            mode="sent"
            :busy="busyInvIds.has(invitation.id)"
            @cancel="askCancel"
          />
        </li>
      </ul>
    </div>

    <ConfirmDialog
      :open="pending !== null"
      :title="confirmCopy.title"
      :message="confirmCopy.message"
      :confirm-text="confirmCopy.confirmText"
      danger
      @confirm="runPending"
      @cancel="pending = null"
    />
  </section>
</template>

<style scoped>
.connections {
  display: grid;
  gap: var(--sp-4);
  align-content: start;
  max-width: 720px;
  margin: 0 auto;
  padding: var(--sp-4) var(--page-x) var(--section-y);
}

.connections__title {
  margin: 0;
  font-size: var(--fs-h1);
}

.connections__panel {
  display: grid;
  gap: var(--sp-4);
  min-height: 240px;
  align-content: start;
}

.connections__search {
  max-width: 560px;
}

.connections__skeleton {
  display: grid;
  gap: var(--sp-3);
}

.connections__list {
  list-style: none;
  margin: 0;
  padding: 0;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  overflow: hidden;
}

.connections__list > li + li {
  border-top: 1px solid var(--line);
}

.state {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-4);
  padding: var(--sp-7) 0;
}

.state__text {
  margin: 0;
  color: var(--danger);
  font-size: var(--fs-body);
}

.notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3) var(--sp-4);
  padding: var(--sp-4);
  background: var(--accent-soft);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-lg);
}

.notice__text {
  margin: 0;
  font-size: var(--fs-body);
  color: var(--ink);
}

.notice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}
</style>
