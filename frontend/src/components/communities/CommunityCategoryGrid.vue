<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'
import type { CommunityCategory } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import Emoji from '@/components/ui/Emoji.vue'

interface CategoryCell {
  key: CommunityCategory
  title: string
  /** 淡色底（只用 mint-1／sand-1／fill 系，上面一律放 --ink） */
  tone: 'mint' | 'sand' | 'fill'
}

// 分類入口：Nacre 風 4:5 tile，手機橫向捲動。沒有照片時用「淡色底＋Emoji」構圖。
const CELLS: CategoryCell[] = [
  { key: 'course', title: COMMUNITY_CATEGORY_LABELS.course, tone: 'mint' },
  { key: 'language', title: COMMUNITY_CATEGORY_LABELS.language, tone: 'sand' },
  { key: 'skill', title: COMMUNITY_CATEGORY_LABELS.skill, tone: 'fill' },
  { key: 'interest', title: COMMUNITY_CATEGORY_LABELS.interest, tone: 'mint' },
  { key: 'project', title: COMMUNITY_CATEGORY_LABELS.project, tone: 'sand' },
  { key: 'sport', title: COMMUNITY_CATEGORY_LABELS.sport, tone: 'fill' },
]

/**
 * counts：各分類的社群數。缺欄位＝載入中（顯示 …）；null＝載入失敗（顯示 —）。
 * active：目前篩選的分類（空字串＝全部）。
 */
defineProps<{
  counts: Partial<Record<CommunityCategory, number | null>>
  active: CommunityCategory | ''
}>()

const emit = defineEmits<{ select: [category: CommunityCategory] }>()

function countNumber(count: number | null | undefined): string {
  if (count === undefined) return '…'
  if (count === null) return '—'
  return String(count)
}

function hasCount(count: number | null | undefined): count is number {
  return typeof count === 'number'
}
</script>

<template>
  <ul class="cat-grid">
    <li v-for="cell in CELLS" :key="cell.key" class="cat-grid__cell">
      <button
        type="button"
        class="cat"
        :class="[`tone-${cell.tone}`, { 'is-on': active === cell.key }]"
        :aria-pressed="active === cell.key ? 'true' : 'false'"
        @click="emit('select', cell.key)"
      >
        <span class="cat__art" aria-hidden="true">
          <Emoji :name="cell.key" :size="56" />
        </span>
        <span class="cat__label">
          <PhCheck v-if="active === cell.key" :size="12" weight="bold" aria-hidden="true" />
          <span class="cat__title">{{ cell.title }}</span>
          <span class="cat__count">
            <span>{{ countNumber(counts[cell.key]) }}</span>
            <span v-if="hasCount(counts[cell.key])" class="visually-hidden"> 個社群</span>
          </span>
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
/* 手機橫向捲動（單格 144px 寬）；桌機六格剛好排完 */
.cat-grid {
  display: flex;
  gap: var(--gap);
  margin: 0;
  padding: 0 0 var(--sp-1);
  list-style: none;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
  overscroll-behavior-x: contain;
}

.cat-grid::-webkit-scrollbar {
  display: none;
}

.cat-grid__cell {
  flex: 0 0 144px;
  min-width: 0;
  scroll-snap-align: start;
}

.cat {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 4 / 5;
  padding: 0;
  border: 1.5px solid transparent;
  border-radius: var(--r-lg);
  background: var(--fill);
  color: var(--ink);
  cursor: pointer;
  overflow: hidden;
  text-align: left;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  transition: transform var(--dur-press) var(--ease-out);
}

.cat:active {
  transform: scale(0.97);
}

.cat:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.cat.tone-mint {
  background: var(--mint-1);
}

.cat.tone-sand {
  background: var(--sand-1);
}

.cat.tone-fill {
  background: var(--fill-strong);
}

/* 選中：ink 邊框＋✓＋字重（不只靠填色） */
.cat.is-on {
  border-color: var(--ink);
}

.cat.is-on .cat__title {
  font-weight: var(--fw-semibold);
}

.cat__art {
  position: absolute;
  inset: 0 0 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: transform var(--dur-base) var(--ease-out);
}

/* 白色 pill 標籤＋深色計數圓（距邊 12px 的 Nacre 規格；144px 寬下改距邊 8px 以容納三個元素） */
.cat__label {
  position: absolute;
  left: var(--sp-2);
  right: var(--sp-2);
  bottom: var(--sp-2);
  display: flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 var(--sp-1) 0 var(--sp-3);
  border-radius: var(--r-pill);
  background: var(--surface);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.cat__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cat__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--on-ink);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
}

@media (hover: hover) and (pointer: fine) {
  .cat:hover .cat__art {
    transform: scale(1.04);
  }
}
</style>
