<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TileGrid from '@/components/ui/TileGrid.vue'

// 分區的三態外殼：載入中（骨架）／錯誤（可重試）／空狀態；其餘情況顯示預設 slot。
withDefaults(
  defineProps<{
    loading: boolean
    error: string
    empty: boolean
    emptyTitle: string
    emptyText?: string
    skeleton?: 'tile' | 'line'
    skeletonCount?: number
  }>(),
  { skeleton: 'line', skeletonCount: 3 },
)

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="panel-status">
    <TileGrid v-if="loading && skeleton === 'tile'" aria-busy="true">
      <Skeleton v-for="n in skeletonCount" :key="n" shape="tile" />
    </TileGrid>
    <div v-else-if="loading" class="panel-lines" aria-busy="true">
      <Skeleton v-for="n in skeletonCount" :key="n" shape="line" />
    </div>
    <div v-else-if="error" class="panel-error">
      <EmptyState title="載入失敗" :text="error" />
      <PillButton size="sm" variant="outline" @click="emit('retry')">重新載入</PillButton>
    </div>
    <EmptyState v-else-if="empty" :title="emptyTitle" :text="emptyText" />
    <slot v-else />
  </div>
</template>

<style scoped>
.panel-lines {
  display: grid;
  gap: 12px;
}

.panel-error {
  display: grid;
  justify-items: start;
  gap: 16px;
}
</style>
