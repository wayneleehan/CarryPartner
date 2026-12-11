<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { getCommunity, joinCommunity, leaveCommunity } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunityDetail, JoinIn } from '@/api/types'
import { CommunityKey, isCommunityRoute } from '@/composables/useCommunityContext'
import { useToastStore } from '@/stores/toast'
import Tabs from '@/components/ui/Tabs.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import CommunityHeader, { type JoinState } from '@/components/community/CommunityHeader.vue'
import JoinRequestDialog from '@/components/community/JoinRequestDialog.vue'
import {
  canViewContent,
  isAdmin,
  isMember,
  isOwner,
} from '@/components/community/communityAccess'

// 社群頁外框：載入社群、提供 CommunityKey 給子分頁、處理加入／申請／退出。
const route = useRoute()
const toast = useToastStore()

const communityId = computed(() => Number(route.params.id))
const community = ref<CommunityDetail | null>(null)
const loading = ref(false)
const notFound = ref(false)
const loadError = ref<string | null>(null)

const joinOpen = ref(false)
const joining = ref(false)
const leaveOpen = ref(false)
const leaving = ref(false)

// 同一頁切換社群 id 時，只採用最後一次請求的結果
let loadSeq = 0

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.detail : '發生錯誤，請稍後再試'
}

async function load(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  notFound.value = false
  loadError.value = null
  community.value = null
  try {
    const detail = await getCommunity(communityId.value)
    if (seq === loadSeq) community.value = detail
  } catch (err) {
    if (seq !== loadSeq) return
    if (err instanceof ApiError && err.status === 404) notFound.value = true
    else loadError.value = errorText(err)
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

// 子分頁呼叫 reload 時保留畫面，只在失敗時提示
async function reload(): Promise<void> {
  const seq = loadSeq
  try {
    const detail = await getCommunity(communityId.value)
    if (seq === loadSeq) community.value = detail
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  }
}

provide(CommunityKey, { community, reload })

// 監看「是否在社群路由」與 id：離開社群頁的轉場期間 route.params.id 會變成別頁的值，故只在社群路由時載入；
// 切換子分頁（同一社群）不會重新載入。
watch(
  () => [isCommunityRoute(route.name), communityId.value] as const,
  ([inCommunity]) => {
    if (!inCommunity) return
    void load()
  },
  { immediate: true },
)

const inviteCode = computed(() => {
  const code = route.query.code
  return typeof code === 'string' && code.length > 0 ? code : undefined
})

const inviteHint = computed(
  () => community.value !== null && !isMember(community.value) && inviteCode.value !== undefined,
)

// 判斷順序依 spec 加入規則：已滿（規則 1）先於待接受邀請（規則 2）
const joinState = computed<JoinState>(() => {
  const c = community.value
  if (!c) return 'join'
  if (isOwner(c)) return 'owner'
  if (isMember(c)) return 'member'
  if (c.member_count >= c.max_members) return 'full'
  if (c.has_pending_invite) return 'invited'
  if (c.my_request_status === 'pending') return 'pending'
  // 公開社群，或私密社群帶有邀請碼（直接加入）時標為「加入社群」；否則需申請
  return c.visibility === 'public' || inviteCode.value !== undefined ? 'join' : 'request'
})

// 私密社群沒有邀請碼、也沒有待接受邀請時，需先填申請訊息
function onJoinClick(): void {
  const c = community.value
  if (!c) return
  if (joinState.value === 'request' && inviteCode.value === undefined) {
    joinOpen.value = true
    return
  }
  void submitJoin(undefined)
}

async function submitJoin(message: string | undefined): Promise<void> {
  const c = community.value
  if (!c) return
  const body: JoinIn = {}
  if (message) body.message = message
  if (inviteCode.value) body.invite_code = inviteCode.value

  joining.value = true
  try {
    const out = await joinCommunity(c.id, body)
    community.value = out.community
    joinOpen.value = false
    toast.push({
      text: out.status === 'joined' ? '已加入社群' : '已送出申請，等待管理員審核',
      kind: 'success',
    })
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    joining.value = false
  }
}

async function confirmLeave(): Promise<void> {
  const c = community.value
  if (!c) return
  leaving.value = true
  try {
    await leaveCommunity(c.id)
    leaveOpen.value = false
    toast.push({ text: '已退出社群', kind: 'success' })
    await reload()
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    leaving.value = false
  }
}

// 分頁：私密非成員只剩簡介；管理分頁只給管理員
const tabs = computed(() => {
  const c = community.value
  if (!c) return []
  const params = { id: String(communityId.value) }
  const items = [
    { key: 'about', label: '簡介', to: { name: 'community-about', params } },
    { key: 'discussion', label: '討論', to: { name: 'community-discussion', params } },
    { key: 'announcements', label: '公告', to: { name: 'community-announcements', params } },
    { key: 'goals', label: '目標', to: { name: 'community-goals', params } },
    { key: 'events', label: '活動', to: { name: 'community-events', params } },
    { key: 'members', label: '成員', to: { name: 'community-members', params } },
  ]
  if (isAdmin(c)) {
    items.push({ key: 'manage', label: '管理', to: { name: 'community-manage', params } })
  }
  return canViewContent(c) ? items : items.slice(0, 1)
})

const showContent = computed(
  () =>
    community.value !== null &&
    (canViewContent(community.value) || route.name === 'community-about'),
)
</script>

<template>
  <section class="cv container">
    <template v-if="community">
      <CommunityHeader
        :community="community"
        :join-state="joinState"
        :busy="joining || leaving"
        :invite-hint="inviteHint"
        @join="onJoinClick"
        @leave="leaveOpen = true"
      />

      <Tabs :routes="tabs" variant="chips" aria-label="社群分頁" class="cv-tabs" />

      <div class="cv-body">
        <RouterView v-if="showContent" />
        <EmptyState
          v-else
          title="加入社群後才能查看"
          text="這是私密社群，加入後即可查看討論、公告、目標、活動與成員。"
        />
      </div>

      <JoinRequestDialog
        :open="joinOpen"
        :community-name="community.name"
        :busy="joining"
        @submit="(message) => submitJoin(message || undefined)"
        @close="joinOpen = false"
      />

      <ConfirmDialog
        :open="leaveOpen"
        title="退出社群"
        :message="`確定要退出「${community.name}」嗎？`"
        confirm-text="退出社群"
        danger
        @confirm="confirmLeave"
        @cancel="leaveOpen = false"
      />
    </template>

    <template v-else-if="loading">
      <div class="cv-skeleton" aria-busy="true">
        <Skeleton shape="tile" />
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>
    </template>

    <EmptyState
      v-else-if="notFound"
      class="cv-state"
      title="找不到這個社群"
      text="社群可能已被刪除，或網址有誤。"
    >
      <template #action>
        <PillButton :to="{ name: 'communities' }" size="sm">回到社群列表</PillButton>
      </template>
    </EmptyState>

    <EmptyState v-else class="cv-state" title="社群載入失敗" :text="loadError ?? undefined">
      <template #action>
        <PillButton size="sm" @click="load">重新載入</PillButton>
      </template>
    </EmptyState>
  </section>
</template>

<style scoped>
.cv {
  padding-bottom: var(--section-y);
}

.cv-tabs {
  margin-bottom: var(--sp-6);
}

.cv-body {
  min-height: 240px;
}

.cv-skeleton {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
  gap: var(--sp-6);
  padding-top: var(--sp-6);
}

.cv-state {
  padding-top: var(--sp-9);
}

@media (max-width: 767px) {
  .cv-skeleton {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
