<script setup lang="ts">
import { ref } from 'vue'
import { hideMyBadge, listMyBadges, restoreMyBadge } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { MyBadge } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import PillButton from '@/components/ui/PillButton.vue'
import PanelStatus from './PanelStatus.vue'
import { fromNow } from '@/utils/format'
import { useLoader } from './useLoader'

const toast = useToastStore()
const { data, loading, error, load } = useLoader<MyBadge[]>(() => listMyBadges(), [])
const busyId = ref<number | null>(null)

// 隱藏／恢復：收到的人可自行決定是否在 Profile 上顯示這個 Badge
async function toggleHidden(badge: MyBadge): Promise<void> {
  if (busyId.value !== null) return
  busyId.value = badge.id
  try {
    if (badge.hidden) {
      await restoreMyBadge(badge.id)
      toast.push({ text: '已恢復顯示', kind: 'success' })
    } else {
      await hideMyBadge(badge.id)
      toast.push({ text: '已隱藏這個 Badge', kind: 'success' })
    }
    const hidden = !badge.hidden
    data.value = data.value.map((b) => (b.id === badge.id ? { ...b, hidden } : b))
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '操作失敗，請稍後再試', kind: 'error' })
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <div class="badges">
    <p class="badges-note">隱藏的 Badge 不會顯示在你的 Profile 上，也不計入統計。</p>
    <PanelStatus
      :loading="loading"
      :error="error"
      :empty="data.length === 0"
      empty-title="還沒有收到 Badge"
      empty-text="和同學建立連結並完成交流後，對方就能送你 Badge。"
      @retry="load"
    >
      <ul class="badge-list">
        <li v-for="badge in data" :key="badge.id" class="badge-row" :class="{ 'is-hidden': badge.hidden }">
          <div class="badge-main">
            <p class="badge-label">
              {{ badge.label }}
              <span v-if="badge.hidden" class="badge-flag">已隱藏</span>
            </p>
            <p class="badge-meta">{{ badge.giver.nickname }}・{{ fromNow(badge.created_at) }}</p>
          </div>
          <PillButton
            size="sm"
            variant="ghost"
            :loading="busyId === badge.id"
            @click="toggleHidden(badge)"
          >
            {{ badge.hidden ? '恢復顯示' : '隱藏' }}
          </PillButton>
        </li>
      </ul>
    </PanelStatus>
  </div>
</template>

<style scoped>
.badges-note {
  margin-bottom: 24px;
  color: var(--muted);
  font-size: var(--fs-small);
}

.badge-list {
  border-top: 1px solid var(--line-strong);
}

.badge-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 0;
  border-bottom: 1px solid var(--line);
}

.badge-row.is-hidden .badge-label {
  color: var(--muted);
}

.badge-main {
  min-width: 0;
}

.badge-label {
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.badge-flag {
  margin-left: 8px;
  font-size: var(--fs-small);
  font-weight: var(--fw-regular);
  color: var(--muted);
}

.badge-meta {
  color: var(--muted);
  font-size: var(--fs-small);
}
</style>
