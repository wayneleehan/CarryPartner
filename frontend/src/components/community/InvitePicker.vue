<script setup lang="ts">
import { computed, ref } from 'vue'
import Avatar from '@/components/ui/Avatar.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import type { UserSummary } from '@/api/types'

// 從「我的連結」挑人邀請。父層已排除成員、待處理邀請與待審核申請。
const props = defineProps<{
  candidates: UserSummary[]
  busyUserId: number | null
}>()

const emit = defineEmits<{
  invite: [userId: number]
}>()

const q = ref('')

const filtered = computed(() => {
  const keyword = q.value.trim().toLowerCase()
  if (!keyword) return props.candidates
  return props.candidates.filter(
    (u) =>
      u.nickname.toLowerCase().includes(keyword) || u.username.toLowerCase().includes(keyword),
  )
})
</script>

<template>
  <div class="ip">
    <TextField v-model="q" label="搜尋我的連結" placeholder="輸入暱稱或帳號" name="invite-search" />

    <EmptyState
      v-if="candidates.length === 0"
      title="沒有可以邀請的連結"
      text="先和同學建立連結，就能從這裡邀請他們加入。"
    />
    <EmptyState v-else-if="filtered.length === 0" title="找不到符合的同學" />

    <ul v-else class="ip-list">
      <li v-for="user in filtered" :key="user.id" class="ip-row">
        <Avatar :src="user.avatar_url" :name="user.nickname" :size="40" />
        <div class="ip-body">
          <p class="ip-name">{{ user.nickname }}</p>
          <p class="ip-sub">{{ [user.school, user.department].filter(Boolean).join('・') || `@${user.username}` }}</p>
        </div>
        <PillButton
          size="sm"
          :disabled="busyUserId !== null"
          :loading="busyUserId === user.id"
          @click="emit('invite', user.id)"
        >
          邀請
        </PillButton>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ip {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.ip-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.ip-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: var(--sp-3) 0;
}

.ip-row + .ip-row {
  border-top: 1px solid var(--line);
}

.ip-body {
  flex: 1;
  min-width: 0;
}

.ip-name {
  font-weight: var(--fw-semibold);
  overflow-wrap: anywhere;
}

.ip-sub {
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}
</style>
