<script setup lang="ts">
import { computed, type Component } from 'vue'

const props = withDefaults(
  defineProps<{
    icon: Component
    label: string
    badge?: number
    size?: 'sm' | 'md'
  }>(),
  { badge: 0, size: 'md' },
)

const badgeText = computed(() => (props.badge > 99 ? '99+' : String(props.badge)))
const ariaLabel = computed(() =>
  props.badge > 0 ? `${props.label}（${badgeText.value}）` : props.label,
)
</script>

<template>
  <button type="button" class="icon-button" :class="`icon-button--${size}`" :aria-label="ariaLabel">
    <component :is="icon" :size="size === 'sm' ? 16 : 20" aria-hidden="true" />
    <span v-if="badge > 0" class="icon-badge" aria-hidden="true">{{ badgeText }}</span>
  </button>
</template>

<style scoped>
.icon-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--btn-h);
  height: var(--btn-h);
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--fill-strong);
  color: var(--ink);
  cursor: pointer;
  transition:
    background-color var(--dur-fast) ease,
    transform var(--dur-press) var(--ease-out);
}

.icon-button--sm {
  width: var(--btn-h-sm);
  height: var(--btn-h-sm);
}

/* sm 視覺 36px，點擊範圍擴張到 44px */
.icon-button--sm::after {
  content: '';
  position: absolute;
  inset: -4px;
}

.icon-button:active {
  transform: scale(0.94);
}

@media (hover: hover) and (pointer: fine) {
  .icon-button:hover {
    background: var(--sand-3);
  }
}

.icon-badge {
  position: absolute;
  top: -2px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--r-pill);
  background: var(--unread);
  color: var(--surface);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  line-height: 18px;
  text-align: center;
}
</style>
