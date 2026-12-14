<script setup lang="ts">
import { RouterLink } from 'vue-router'

// 「社群｜活動」segmented：兩個路由共用，各自維持自己的 URL。
defineProps<{ active: 'communities' | 'events' }>()
</script>

<template>
  <nav class="ces" aria-label="社群與活動">
    <RouterLink
      to="/communities"
      class="ces__item"
      :class="{ 'is-on': active === 'communities' }"
      :aria-current="active === 'communities' ? 'page' : undefined"
    >
      社群
    </RouterLink>
    <RouterLink
      to="/events"
      class="ces__item"
      :class="{ 'is-on': active === 'events' }"
      :aria-current="active === 'events' ? 'page' : undefined"
    >
      活動
    </RouterLink>
  </nav>
</template>

<style scoped>
.ces {
  display: inline-flex;
  gap: var(--sp-1);
  padding: var(--sp-1);
  border-radius: var(--r-pill);
  background: var(--fill-strong);
}

.ces__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 88px;
  height: var(--btn-h);
  padding: 0 var(--sp-5);
  border-radius: var(--r-pill);
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  color: var(--ink-2);
  transition:
    background-color var(--dur-fast) var(--ease-out),
    transform var(--dur-press) var(--ease-out);
}

.ces__item:active {
  transform: scale(0.97);
}

/* 選中：surface 底＋陰影＋字重 600（不只靠顏色） */
.ces__item.is-on {
  background: var(--surface);
  box-shadow: var(--shadow-1);
  color: var(--ink);
  font-weight: var(--fw-semibold);
}

@media (hover: hover) and (pointer: fine) {
  .ces__item:not(.is-on):hover {
    color: var(--ink);
  }
}
</style>

<style scoped>
/* 桌機頂部導覽已有「社群／活動」，不重複顯示；手機沒有，保留 */
@media (min-width: 768px) {
  .ces {
    display: none;
  }
}
</style>
