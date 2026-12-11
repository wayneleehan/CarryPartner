<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import PillButton from '@/components/ui/PillButton.vue'

// 搜尋結果的一個分組（人物／貼文／社群）：標題＋總數＋「查看全部」；內容放在 grouped list。
// 沒有結果時只顯示一行說明，不佔大版面。
defineProps<{
  title: string
  total: number
  /** 目前畫面上已顯示的筆數；只有 total 大於它時才出現「查看全部」 */
  shown: number
  moreTo: RouteLocationRaw
  emptyTitle: string
}>()
</script>

<template>
  <section class="search-section">
    <header class="search-section__head">
      <h2 class="search-section__title">
        {{ title }}<span class="search-section__count">{{ total }}</span>
      </h2>
      <PillButton v-if="total > shown" :to="moreTo" variant="ghost" size="sm">查看全部</PillButton>
    </header>
    <p v-if="total === 0" class="search-section__empty">{{ emptyTitle }}</p>
    <div v-else class="search-list">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.search-section + .search-section {
  margin-top: var(--sp-6);
}

.search-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  min-height: 36px;
  margin-bottom: var(--sp-2);
}

.search-section__title {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
}

.search-section__count {
  min-width: 22px;
  padding: 0 7px;
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--ink-2);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  line-height: 22px;
  text-align: center;
}

.search-section__empty {
  margin: 0;
  padding: var(--sp-3) 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.search-list {
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--surface);
}

.search-list > :deep(* + *) {
  border-top: 1px solid var(--line);
}
</style>
