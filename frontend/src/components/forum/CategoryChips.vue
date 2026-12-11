<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'
import type { PostCategory } from '@/api/types'
import { POST_CATEGORY_LABELS } from '@/constants'
import Emoji from '@/components/ui/Emoji.vue'
import { POST_CATEGORY_EMOJI } from './categories'

// 論壇分類 chips（redesign-v2 §3.2）：橫向捲動、不換行；選中＝薄荷底＋ink 邊框＋✓＋字重 600。
defineProps<{ modelValue: PostCategory | 'all' }>()
const emit = defineEmits<{ 'update:modelValue': [key: PostCategory | 'all'] }>()

const CATEGORIES = Object.keys(POST_CATEGORY_LABELS) as PostCategory[]
</script>

<template>
  <div class="cat-chips" role="group" aria-label="論壇分類">
    <button
      type="button"
      class="cat-chip"
      :class="{ 'is-on': modelValue === 'all' }"
      :aria-pressed="modelValue === 'all' ? 'true' : 'false'"
      @click="emit('update:modelValue', 'all')"
    >
      <PhCheck v-if="modelValue === 'all'" :size="12" weight="bold" aria-hidden="true" />
      全部
    </button>
    <button
      v-for="cat in CATEGORIES"
      :key="cat"
      type="button"
      class="cat-chip"
      :class="{ 'is-on': modelValue === cat }"
      :aria-pressed="modelValue === cat ? 'true' : 'false'"
      @click="emit('update:modelValue', cat)"
    >
      <PhCheck v-if="modelValue === cat" :size="12" weight="bold" aria-hidden="true" />
      <Emoji v-else :name="POST_CATEGORY_EMOJI[cat]" :size="16" />
      {{ POST_CATEGORY_LABELS[cat] }}
    </button>
  </div>
</template>

<style scoped>
.cat-chips {
  display: flex;
  gap: var(--sp-2);
  min-width: 0;
  /* 負邊距讓橫向捲動貼到螢幕邊，捲出去的 chip 不被內距截斷 */
  margin-inline: calc(var(--page-x) * -1);
  padding: 4px var(--page-x);
  margin-block: -4px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}

.cat-chips::-webkit-scrollbar {
  display: none;
}

.cat-chip {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 14px;
  border: 1.5px solid transparent;
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  -webkit-touch-callout: none;
  touch-action: manipulation;
  transition:
    background var(--dur-fast) var(--ease-out),
    transform var(--dur-press) var(--ease-out);
}

/* 觸控範圍擴張到 44px */
.cat-chip::after {
  content: '';
  position: absolute;
  inset: -4px 0;
}

.cat-chip.is-on {
  border-color: var(--ink);
  background: var(--mint-1);
  font-weight: var(--fw-semibold);
}

.cat-chip:active {
  transform: scale(0.97);
}

.cat-chip:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .cat-chip:not(.is-on):hover {
    background: var(--fill-strong);
  }
}
</style>
