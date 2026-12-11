<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  cols?: { base?: number; sm?: number; lg?: number }
}>()

// 預設：手機 2 欄、≥768 三欄、≥1024 四欄
const colCounts = computed(() => ({
  base: props.cols?.base ?? 2,
  sm: props.cols?.sm ?? 3,
  lg: props.cols?.lg ?? 4,
}))
</script>

<template>
  <div
    class="tile-grid"
    :style="{
      '--cols-base': colCounts.base,
      '--cols-sm': colCounts.sm,
      '--cols-lg': colCounts.lg,
    }"
  >
    <slot />
  </div>
</template>

<style scoped>
.tile-grid {
  display: grid;
  grid-template-columns: repeat(var(--cols-base, 2), minmax(0, 1fr));
  gap: var(--sp-5) var(--gap);
}

@media (min-width: 768px) {
  .tile-grid {
    grid-template-columns: repeat(var(--cols-sm, 3), minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  .tile-grid {
    grid-template-columns: repeat(var(--cols-lg, 4), minmax(0, 1fr));
  }
}
</style>
