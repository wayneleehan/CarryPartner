<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  approveJoinRequest,
  deleteCommunity,
  inviteMember,
  listJoinRequests,
  listMembers,
  regenerateInviteCode,
  rejectJoinRequest,
} from '@/api/communities'
import { listConnections } from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { Connection, JoinRequest, UserSummary } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import { useCountersStore } from '@/stores/counters'
import { useToastStore } from '@/stores/toast'
import Avatar from '@/components/ui/Avatar.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import DeleteCommunityDialog from '@/components/community/DeleteCommunityDialog.vue'
import InvitePicker from '@/components/community/InvitePicker.vue'
import { inviteLink, isAdmin, isOwner } from '@/components/community/communityAccess'

// 管理分頁：只給建立者與管理員。非管理員直接進入網址時顯示空狀態。
const { community, reload } = useCommunityContext()
const toast = useToastStore()
const counters = useCountersStore()
const router = useRouter()

const requests = ref<JoinRequest[]>([])
const invites = ref<JoinRequest[]>([])
const memberIds = ref<Set<number>>(new Set())
const connections = ref<Connection[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

// 目前進行中的動作鍵（例如 "approve-3"、"invite-7"），同時間只允許一個
const busy = ref<string | null>(null)
const regenerateOpen = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.detail : '發生錯誤，請稍後再試'
}

const pendingRequests = computed(() =>
  requests.value.filter((r) => r.direction === 'request' && r.status === 'pending'),
)

// 已是成員、已有待處理邀請、或已送出加入申請者，不列入可邀請名單
const excludedUserIds = computed(() => {
  const ids = new Set<number>(memberIds.value)
  for (const r of requests.value) ids.add(r.user.id)
  for (const r of invites.value) ids.add(r.user.id)
  return ids
})

const candidates = computed<UserSummary[]>(() =>
  connections.value
    .map((c) => c.user)
    .filter((u) => !excludedUserIds.value.has(u.id)),
)

const inviteUrl = computed(() => {
  const c = community.value
  if (!c || !c.invite_code) return ''
  return inviteLink(window.location.origin, c.id, c.invite_code)
})

async function load(): Promise<void> {
  const c = community.value
  if (!c || !isAdmin(c)) return
  loading.value = true
  error.value = null
  try {
    const [joinRequests, members, conns] = await Promise.all([
      listJoinRequests(c.id),
      listMembers(c.id),
      listConnections(),
    ])
    requests.value = joinRequests.filter((r) => r.direction === 'request')
    invites.value = joinRequests.filter((r) => r.direction === 'invite' && r.status === 'pending')
    memberIds.value = new Set(members.map((m) => m.user.id))
    connections.value = conns
  } catch (err) {
    error.value = errorText(err)
  } finally {
    loading.value = false
  }
}

// 社群 id 或自己的角色改變時重新載入（例如加入後被核准成為管理員）
watch(
  () => [community.value?.id, community.value?.my_role] as const,
  () => void load(),
  { immediate: true },
)

async function approve(r: JoinRequest): Promise<void> {
  const c = community.value
  if (!c) return
  busy.value = `approve-${r.id}`
  try {
    await approveJoinRequest(c.id, r.id)
    requests.value = requests.value.filter((item) => item.id !== r.id)
    memberIds.value = new Set([...memberIds.value, r.user.id])
    toast.push({ text: `已核准 ${r.user.nickname} 加入`, kind: 'success' })
    await reload()
    void counters.refresh()
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busy.value = null
  }
}

async function reject(r: JoinRequest): Promise<void> {
  const c = community.value
  if (!c) return
  busy.value = `reject-${r.id}`
  try {
    await rejectJoinRequest(c.id, r.id)
    requests.value = requests.value.filter((item) => item.id !== r.id)
    toast.push({ text: `已拒絕 ${r.user.nickname} 的申請`, kind: 'success' })
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busy.value = null
  }
}

async function invite(userId: number): Promise<void> {
  const c = community.value
  const target = connections.value.find((conn) => conn.user.id === userId)?.user
  if (!c) return
  busy.value = `invite-${userId}`
  try {
    const created = await inviteMember(c.id, { user_id: userId })
    invites.value = [...invites.value, created]
    toast.push({ text: `已送出邀請給 ${target?.nickname ?? '對方'}`, kind: 'success' })
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busy.value = null
  }
}

async function copyInviteUrl(): Promise<void> {
  if (!inviteUrl.value) return
  try {
    await navigator.clipboard.writeText(inviteUrl.value)
    toast.push({ text: '已複製邀請連結', kind: 'success' })
  } catch {
    toast.push({ text: '無法自動複製，請手動選取網址', kind: 'error' })
  }
}

async function confirmRegenerate(): Promise<void> {
  const c = community.value
  if (!c) return
  busy.value = 'regenerate'
  try {
    await regenerateInviteCode(c.id)
    regenerateOpen.value = false
    toast.push({ text: '已重新產生邀請連結，舊連結將失效', kind: 'success' })
    await reload()
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busy.value = null
  }
}

async function confirmDelete(): Promise<void> {
  const c = community.value
  if (!c) return
  deleting.value = true
  try {
    await deleteCommunity(c.id)
    toast.push({ text: '社群已刪除', kind: 'success' })
    await router.push({ name: 'communities' })
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div v-if="community && isAdmin(community)" class="manage">
    <p v-if="error" class="manage-error">{{ error }}</p>

    <section class="manage-section">
      <h2 class="manage-heading">待審核申請</h2>
      <div v-if="loading && requests.length === 0" class="manage-skeleton" aria-busy="true">
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>
      <EmptyState v-else-if="pendingRequests.length === 0" title="目前沒有待審核的申請" />
      <ul v-else class="manage-list">
        <li v-for="r in pendingRequests" :key="r.id" class="manage-row">
          <Avatar :src="r.user.avatar_url" :name="r.user.nickname" :size="40" />
          <div class="manage-body">
            <p class="manage-name">{{ r.user.nickname }}</p>
            <p v-if="r.message" class="manage-sub">「{{ r.message }}」</p>
          </div>
          <div class="manage-actions">
            <PillButton
              size="sm"
              variant="solid"
              :disabled="busy !== null"
              :loading="busy === `approve-${r.id}`"
              @click="approve(r)"
            >
              核准
            </PillButton>
            <PillButton
              size="sm"
              :disabled="busy !== null"
              :loading="busy === `reject-${r.id}`"
              @click="reject(r)"
            >
              拒絕
            </PillButton>
          </div>
        </li>
      </ul>

      <template v-if="invites.length > 0">
        <h3 class="manage-subheading">待回覆的邀請</h3>
        <ul class="manage-list">
          <li v-for="r in invites" :key="r.id" class="manage-row">
            <Avatar :src="r.user.avatar_url" :name="r.user.nickname" :size="40" />
            <div class="manage-body">
              <p class="manage-name">{{ r.user.nickname }}</p>
              <p class="manage-sub">已發出邀請，等待對方回覆</p>
            </div>
          </li>
        </ul>
      </template>
    </section>

    <section class="manage-section">
      <h2 class="manage-heading">邀請成員</h2>
      <p class="manage-desc">從你的連結中挑選同學邀請加入。</p>
      <div v-if="loading && connections.length === 0" class="manage-skeleton" aria-busy="true">
        <Skeleton shape="line" />
      </div>
      <InvitePicker
        v-else
        :candidates="candidates"
        :busy-user-id="busy?.startsWith('invite-') ? Number(busy.slice(7)) : null"
        @invite="invite"
      />
    </section>

    <section class="manage-section">
      <h2 class="manage-heading">邀請連結</h2>
      <p class="manage-desc">
        任何人打開此連結即可加入；重新產生後舊連結會失效。
      </p>
      <div class="manage-link">
        <code class="manage-url">{{ inviteUrl || '—' }}</code>
        <div class="manage-actions">
          <PillButton size="sm" :disabled="!inviteUrl" @click="copyInviteUrl">複製連結</PillButton>
          <PillButton size="sm" :disabled="busy !== null" @click="regenerateOpen = true">
            重新產生
          </PillButton>
        </div>
      </div>
    </section>

    <section class="manage-section">
      <h2 class="manage-heading">社群設定</h2>
      <div class="manage-actions">
        <PillButton
          size="sm"
          :to="{ name: 'community-edit', params: { id: String(community.id) } }"
        >
          編輯社群資訊
        </PillButton>
        <PillButton v-if="isOwner(community)" size="sm" variant="danger" @click="deleteOpen = true">
          刪除社群
        </PillButton>
      </div>
    </section>

    <ConfirmDialog
      :open="regenerateOpen"
      title="重新產生邀請連結"
      message="舊的邀請連結會立即失效，確定要重新產生嗎？"
      confirm-text="重新產生"
      danger
      @confirm="confirmRegenerate"
      @cancel="regenerateOpen = false"
    />

    <DeleteCommunityDialog
      :open="deleteOpen"
      :community-name="community.name"
      :busy="deleting"
      @confirm="confirmDelete"
      @cancel="deleteOpen = false"
    />
  </div>

  <EmptyState v-else-if="community" title="僅管理員可以使用管理功能" />
</template>

<style scoped>
.manage {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
}

.manage-error {
  color: var(--danger);
}

.manage-section {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.manage-heading {
  font-family: var(--font-sans);
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.manage-subheading {
  margin-top: 8px;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--muted);
}

.manage-desc {
  color: var(--muted);
  font-size: var(--fs-small);
}

.manage-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.manage-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.manage-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-3) 0;
}

.manage-row + .manage-row {
  border-top: 1px solid var(--line);
}

.manage-body {
  flex: 1;
  min-width: 0;
}

.manage-name {
  font-weight: var(--fw-semibold);
  overflow-wrap: anywhere;
}

.manage-sub {
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.manage-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.manage-link {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
  border-radius: var(--r-md);
  background: var(--fill);
}

.manage-url {
  font-family: inherit;
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
  word-break: break-all;
  color: var(--ink);
}
</style>
