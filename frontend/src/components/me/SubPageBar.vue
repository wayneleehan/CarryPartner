<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { PhCaretLeft } from '@phosphor-icons/vue'

// 子頁頂列：返回上層（我的）＋頁面標題。
withDefaults(
  defineProps<{
    title: string
    to?: string
    backLabel?: string
  }>(),
  { to: '/me', backLabel: '我的' },
)
</script>

<template>
  <div class="subbar">
    <RouterLink :to="to" class="subbar__back">
      <PhCaretLeft :size="20" weight="bold" aria-hidden="true" />
      <span>{{ backLabel }}</span>
    </RouterLink>
    <h1 class="subbar__title h1">{{ title }}</h1>
  </div>
</template>

<style scoped>
.subbar {
  display: grid;
  gap: var(--sp-2);
}

.subbar__back {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  justify-self: start;
  min-height: 44px;
  margin-left: calc(var(--sp-2) * -1);
  padding: 0 var(--sp-3) 0 var(--sp-2);
  border-radius: var(--r-pill);
  color: var(--ink-2);
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  text-decoration: none;
  transition: transform var(--dur-press) var(--ease-out);
}

.subbar__back:active {
  transform: scale(0.97);
}

@media (hover: hover) and (pointer: fine) {
  .subbar__back:hover {
    background: var(--fill);
    color: var(--ink);
  }
}

.subbar__title {
  margin: 0;
  font-size: var(--fs-h1);
  overflow-wrap: anywhere;
}
</style>
