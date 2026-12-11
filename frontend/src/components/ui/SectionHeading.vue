<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  title: string
  eyebrow?: string
  level: 1 | 2 | 3
}>()

const tag = computed(() => `h${props.level}`)
const headingClass = computed(() => ({ 1: 'h1', 2: 'h2', 3: 'h3' })[props.level])
</script>

<template>
  <header class="section-heading">
    <div class="heading-main">
      <p v-if="eyebrow" class="eyebrow">{{ eyebrow }}</p>
      <component :is="tag" :class="headingClass" class="heading-title">{{ title }}</component>
    </div>
    <div v-if="$slots.actions" class="heading-actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.section-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--sp-4);
}

.heading-main {
  min-width: 0;
}

.eyebrow {
  margin-bottom: 6px;
  color: var(--muted);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
}

.heading-title {
  overflow-wrap: anywhere;
}

.heading-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
</style>
