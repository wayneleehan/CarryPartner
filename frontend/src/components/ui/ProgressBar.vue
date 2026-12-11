<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  value: number
  label?: string
}>()

const ratio = computed(() => {
  const v = Number.isFinite(props.value) ? props.value : 0
  return Math.min(1, Math.max(0, v))
})
const percent = computed(() => Math.round(ratio.value * 100))
</script>

<template>
  <div class="progress">
    <div v-if="label" class="progress-head">
      <span>{{ label }}</span>
      <span>{{ percent }}%</span>
    </div>
    <div
      class="progress-track"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="percent"
      :aria-label="label || '進度'"
    >
      <div class="progress-fill" :style="{ transform: `scaleX(${ratio})` }" />
    </div>
  </div>
</template>

<style scoped>
.progress-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--muted);
  font-size: var(--fs-small);
}

.progress-track {
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--fill-strong);
  overflow: hidden;
}

/* 填色只動 transform */
.progress-fill {
  width: 100%;
  height: 100%;
  border-radius: var(--r-pill);
  background: var(--ink);
  transform-origin: left center;
  transition: transform var(--dur-base) var(--ease-out);
}
</style>
