<script setup lang="ts">
import { computed, h, ref, watch, type FunctionalComponent } from 'vue'
import { saveUser, unblockUser, unsaveUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { ConnectionStatus, Invitation, Profile } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { PhBookmarkSimple, PhChatCircleDots, PhPaperPlaneTilt, PhPencilSimple } from '@phosphor-icons/vue'
import HeartBurst from '@/components/fx/HeartBurst.vue'
import IconButton from '@/components/ui/IconButton.vue'
import PillButton from '@/components/ui/PillButton.vue'
import InviteDialog from '@/components/domain/InviteDialog.vue'
import UserMenuActions from '@/components/domain/UserMenuActions.vue'

const props = defineProps<{ profile: Profile }>()

const emit = defineEmits<{
  // 連結狀態、收藏以外的變動（送邀請、封鎖）後，父層重新載入 Profile
  changed: []
}>()

const toast = useToastStore()

const isSelf = computed(() => props.profile.connection.status === 'self')
const blocked = computed(() => props.profile.is_blocked_by_me)

const saved = ref(props.profile.is_saved)
const saving = ref(false)

// 送出邀請後立即顯示「已送出邀請」，不等父層重新載入
const localStatus = ref<ConnectionStatus | null>(null)
const status = computed<ConnectionStatus>(
  () => localStatus.value ?? props.profile.connection.status,
)

// 父層重新載入後以伺服器狀態為準
watch(
  () => props.profile,
  () => {
    localStatus.value = null
    saved.value = props.profile.is_saved
  },
)

function errorText(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.detail : fallback
}

async function toggleSave(): Promise<void> {
  if (saving.value) return
  const next = !saved.value
  saving.value = true
  saved.value = next
  try {
    if (next) await saveUser(props.profile.id)
    else await unsaveUser(props.profile.id)
  } catch (e: unknown) {
    saved.value = !next
    toast.push({
      text: errorText(e, next ? '收藏失敗，請稍後再試' : '取消收藏失敗，請稍後再試'),
      kind: 'error',
    })
  } finally {
    saving.value = false
  }
}

// 收藏鈕：已收藏時換成實心書籤
const SavedIcon: FunctionalComponent = (_, { attrs }) => h(PhBookmarkSimple, { ...attrs, weight: 'fill' })
const saveIcon = computed(() => (saved.value ? SavedIcon : PhBookmarkSimple))

const unblocking = ref(false)

async function unblock(): Promise<void> {
  if (unblocking.value) return
  unblocking.value = true
  try {
    await unblockUser(props.profile.id)
    toast.push({ text: '已解除封鎖', kind: 'success' })
    emit('changed')
  } catch (e: unknown) {
    toast.push({ text: errorText(e, '解除封鎖失敗，請稍後再試'), kind: 'error' })
  } finally {
    unblocking.value = false
  }
}

const inviteOpen = ref(false)

const burst = ref<InstanceType<typeof HeartBurst> | null>(null)

function onSent(_invitation: Invitation): void {
  inviteOpen.value = false
  burst.value?.burst()
  localStatus.value = 'pending_sent'
  toast.push({ text: '已送出交流邀請', kind: 'success' })
  emit('changed')
}

// 對方已先邀請我：改為重新載入，按鈕會變成「回覆邀請」
function onReversePending(): void {
  emit('changed')
}
</script>

<template>
  <div class="profile-actions">
    <template v-if="isSelf">
      <PillButton variant="solid" to="/me/profile/edit" class="profile-actions__main">
        <span class="profile-actions__label"><PhPencilSimple :size="16" aria-hidden="true" />編輯 Profile</span>
      </PillButton>
    </template>

    <template v-else>
      <template v-if="blocked">
        <p class="profile-actions__notice">你已封鎖這位使用者</p>
        <PillButton :disabled="unblocking" @click="unblock">解除封鎖</PillButton>
      </template>

      <template v-if="!blocked">
        <div class="profile-actions__main profile-actions__burst">
          <PillButton v-if="status === 'connected'" variant="solid" :to="`/messages/${profile.id}`">
            <span class="profile-actions__label"><PhChatCircleDots :size="16" aria-hidden="true" />私訊</span>
          </PillButton>
          <PillButton v-else-if="status === 'pending_sent'" disabled>已送出邀請</PillButton>
          <PillButton v-else-if="status === 'pending_received'" variant="solid" to="/connections?tab=received">
            回覆邀請
          </PillButton>
          <PillButton v-else variant="solid" @click="inviteOpen = true">
            <span class="profile-actions__label"><PhPaperPlaneTilt :size="16" aria-hidden="true" />送出交流邀請</span>
          </PillButton>
          <HeartBurst ref="burst" />
        </div>

        <IconButton
          :icon="saveIcon"
          :label="saved ? '已收藏' : '收藏'"
          :aria-pressed="saved"
          @click="toggleSave"
        />
      </template>

      <UserMenuActions
        :user="profile"
        :is-blocked="blocked"
        @changed="emit('changed')"
      />

      <InviteDialog
        v-if="!blocked"
        :open="inviteOpen"
        :receiver="profile"
        @close="inviteOpen = false"
        @sent="onSent"
        @reverse-pending="onReversePending"
      />
    </template>
  </div>
</template>

<style scoped>
.profile-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
}

/* 主要動作吃滿剩餘寬度；收藏、更多為 icon 鈕 */
.profile-actions__main {
  flex: 1 1 160px;
  min-width: 0;
}

.profile-actions__burst {
  position: relative;
  display: flex;
}

.profile-actions__burst > :first-child {
  flex: 1 1 auto;
}

.profile-actions__label {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
}

.profile-actions__notice {
  width: 100%;
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

@media (min-width: 768px) {
  .profile-actions__main {
    flex: 0 0 auto;
  }
}
</style>
