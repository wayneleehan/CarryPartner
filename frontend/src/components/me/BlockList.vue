<script setup lang="ts">
import { ref } from 'vue'
import { listBlocks, unblockUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { UserSummary } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import Avatar from '@/components/ui/Avatar.vue'
import PillButton from '@/components/ui/PillButton.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

const toast = useToastStore()
const { data, loading, error, load } = useLoader<UserSummary[]>(() => listBlocks(), [])
const busyId = ref<number | null>(null)

async function unblock(user: UserSummary): Promise<void> {
  if (busyId.value !== null) return
  busyId.value = user.id
  try {
    await unblockUser(user.id)
    data.value = data.value.filter((u) => u.id !== user.id)
    toast.push({ text: `已解除封鎖 ${user.nickname}`, kind: 'success' })
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '操作失敗，請稍後再試', kind: 'error' })
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <PanelStatus
    :loading="loading"
    :error="error"
    :empty="data.length === 0"
    empty-title="沒有封鎖的使用者"
    empty-text="封鎖後對方看不到你，也不能私訊你。"
    @retry="load"
  >
    <ul class="block-list">
      <li v-for="user in data" :key="user.id" class="block-row">
        <div class="block-user">
          <Avatar :src="user.avatar_url" :name="user.nickname" :size="44" />
          <div class="block-text">
            <p class="block-name">{{ user.nickname }}</p>
            <p class="block-meta">{{ [user.school, user.department].filter(Boolean).join('・') }}</p>
          </div>
        </div>
        <PillButton
          size="sm"
          variant="outline"
          :loading="busyId === user.id"
          :aria-label="`解除封鎖 ${user.nickname}`"
          @click="unblock(user)"
        >
          解除封鎖
        </PillButton>
      </li>
    </ul>
  </PanelStatus>
</template>

<style scoped>
.block-list {
  border-top: 1px solid var(--line-strong);
}

.block-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 0;
  border-bottom: 1px solid var(--line);
}

.block-user {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.block-text {
  min-width: 0;
}

.block-name {
  font-weight: var(--fw-semibold);
}

.block-meta {
  color: var(--muted);
  font-size: var(--fs-small);
}
</style>
