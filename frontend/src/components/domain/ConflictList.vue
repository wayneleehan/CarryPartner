<script setup lang="ts">
import type { CalendarItem } from '@/api/types'
import { formatTimeRange } from '@/utils/format'

defineProps<{ items: CalendarItem[] }>()
</script>

<template>
  <ul class="conflict-list">
    <li v-for="item in items" :key="`${item.source}-${item.id}`" class="conflict-item">
      <span class="conflict-title">{{ item.title }}</span>
      <span class="conflict-time">{{ formatTimeRange(item.start_at, item.end_at) }}</span>
    </li>
  </ul>
</template>

<style scoped>
.conflict-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--sp-1);
}

.conflict-item {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-3);
  font-size: var(--fs-small);
  color: var(--ink);
}

.conflict-title {
  font-weight: var(--fw-medium);
}

.conflict-title::before {
  content: '•';
  margin-right: var(--sp-2);
}

.conflict-time {
  color: var(--ink-2);
}
</style>
