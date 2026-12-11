<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listMembers, removeMember, updateMemberRole } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { Member } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import Avatar from '@/components/ui/Avatar.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import {
  canRemoveMember,
  canToggleAdmin,
  type MemberActor,
} from '@/components/community/communityAccess'
import { ROLE_LABELS } from '@/constants'

const { community, reload } = useCommunityContext()
const auth = useAuthStore()
const toast = useToastStore()

const members = ref<Member[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const busyUserId = ref<number | null>(null)
const removing = ref<Member | null>(null)

const me = computed(() => auth.me?.id ?? null)

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.detail : '發生錯誤，請稍後再試'
}

async function load(): Promise<void> {
  const c = community.value
  if (!c) return
  loading.value = true
  error.value = null
  try {
    members.value = await listMembers(c.id)
  } catch (err) {
    error.value = errorText(err)
  } finally {
    loading.value = false
  }
}

watch(() => community.value?.id, () => void load(), { immediate: true })

function actor(): MemberActor {
  return { my_role: community.value?.my_role ?? null, meId: me.value }
}

function canToggleAdminFor(m: Member): boolean {
  return canToggleAdmin(actor(), m)
}

function canRemoveFor(m: Member): boolean {
  return canRemoveMember(actor(), m)
}

async function toggleAdmin(m: Member): Promise<void> {
  const c = community.value
  if (!c) return
  busyUserId.value = m.user.id
  try {
    const updated = await updateMemberRole(c.id, m.user.id, {
      role: m.role === 'admin' ? 'member' : 'admin',
    })
    members.value = members.value.map((item) => (item.user.id === m.user.id ? updated : item))
    toast.push({
      text: updated.role === 'admin' ? `已將 ${m.user.nickname} 設為管理員` : `已取消 ${m.user.nickname} 的管理員身分`,
      kind: 'success',
    })
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busyUserId.value = null
  }
}

async function confirmRemove(): Promise<void> {
  const c = community.value
  const target = removing.value
  if (!c || !target) return
  busyUserId.value = target.user.id
  try {
    await removeMember(c.id, target.user.id)
    removing.value = null
    toast.push({ text: `已移除 ${target.user.nickname}`, kind: 'success' })
    await load()
    await reload()
  } catch (err) {
    toast.push({ text: errorText(err), kind: 'error' })
  } finally {
    busyUserId.value = null
  }
}

function subline(m: Member): string {
  return [m.user.school, m.user.department].filter(Boolean).join('・')
}
</script>

<template>
  <div v-if="community" class="members">
    <h2 class="members-heading">成員名單</h2>
    <p class="members-count">共 {{ community.member_count }} 位成員</p>

    <div v-if="loading && members.length === 0" class="members-skeleton" aria-busy="true">
      <Skeleton v-for="n in 4" :key="n" shape="line" />
    </div>

    <p v-else-if="error" class="members-error">{{ error }}</p>

    <EmptyState v-else-if="members.length === 0" title="還沒有成員" />

    <ul v-else class="members-list">
      <li v-for="m in members" :key="m.user.id" class="member">
        <Avatar :src="m.user.avatar_url" :name="m.user.nickname" :size="48" />

        <div class="member-body">
          <p class="member-name">
            {{ m.user.nickname }}
            <span v-if="m.user.id === me" class="member-you">（你）</span>
          </p>
          <p v-if="subline(m)" class="member-sub">{{ subline(m) }}</p>
        </div>

        <span class="member-role" :class="`is-${m.role}`">{{ ROLE_LABELS[m.role] }}</span>

        <div v-if="canToggleAdminFor(m) || canRemoveFor(m)" class="member-actions">
          <PillButton
            v-if="canToggleAdminFor(m)"
            size="sm"
            :disabled="busyUserId !== null"
            :loading="busyUserId === m.user.id"
            @click="toggleAdmin(m)"
          >
            {{ m.role === 'admin' ? '取消管理員' : '設為管理員' }}
          </PillButton>
          <PillButton
            v-if="canRemoveFor(m)"
            size="sm"
            :disabled="busyUserId !== null"
            @click="removing = m"
          >
            移除
          </PillButton>
        </div>
      </li>
    </ul>

    <ConfirmDialog
      :open="removing !== null"
      title="移除成員"
      :message="removing ? `確定要將 ${removing.user.nickname} 移出社群嗎？` : ''"
      confirm-text="移除"
      danger
      @confirm="confirmRemove"
      @cancel="removing = null"
    />
  </div>
</template>

<style scoped>
.members {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.members-heading {
  font-family: var(--font-sans);
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.members-count {
  color: var(--muted);
  font-size: var(--fs-small);
}

.members-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  padding: var(--sp-4);
}

.members-error {
  color: var(--danger);
}

.members-list {
  list-style: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--surface);
}

.member {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3) var(--sp-4);
  min-height: 72px;
  padding: var(--sp-4);
}

.member + .member {
  border-top: 1px solid var(--line);
}

.member-body {
  flex: 1;
  min-width: 0;
}

.member-name {
  font-weight: var(--fw-semibold);
  overflow-wrap: anywhere;
}

.member-you {
  font-weight: var(--fw-regular);
  color: var(--muted);
}

.member-sub {
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.member-role {
  font-size: var(--fs-small);
  padding: 2px var(--sp-3);
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--ink);
  font-weight: var(--fw-medium);
  white-space: nowrap;
}

.member-role.is-admin {
  background: var(--sand-1);
}

.member-role.is-owner {
  background: var(--mint-1);
  font-weight: var(--fw-semibold);
}

.member-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  width: 100%;
}

@media (min-width: 768px) {
  .member-actions {
    width: auto;
    margin-left: auto;
  }
}
</style>
