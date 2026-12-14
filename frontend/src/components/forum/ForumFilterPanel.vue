<script setup lang="ts">
import ChipGroup from '@/components/ui/ChipGroup.vue'
import PillButton from '@/components/ui/PillButton.vue'

// 論壇篩選面板：按「篩選」後在搜尋列下方展開（不再常駐分類列）。
// 預設 slot 放分類 chips；其餘為子分類、形式、招募狀態、排序。每次點選立即套用。
interface FilterGroup {
  key: string
  label: string
  options: { value: string; label: string }[]
}

const props = defineProps<{
  groups: FilterGroup[]
  modelValue: Record<string, string>
}>()

const emit = defineEmits<{
  clear: []
  'update:modelValue': [value: Record<string, string>]
}>()

function onGroup(key: string, next: string[]): void {
  emit('update:modelValue', { ...props.modelValue, [key]: next[0] ?? '' })
}

function clearAll(): void {
  emit('clear')
}
</script>

<template>
  <div class="ffp" role="region" aria-label="篩選貼文">
    <section class="ffp__group">
      <h3 class="ffp__label">分類</h3>
      <slot />
    </section>
    <section v-for="group in groups" :key="group.key" class="ffp__group">
      <h3 class="ffp__label">{{ group.label }}</h3>
      <ChipGroup
        :options="group.options"
        :model-value="modelValue[group.key] ? [modelValue[group.key]] : []"
        @update:model-value="onGroup(group.key, $event)"
      />
    </section>
    <div class="ffp__actions">
      <PillButton variant="ghost" size="sm" @click="clearAll">清除篩選</PillButton>
    </div>
  </div>
</template>

<style scoped>
.ffp {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  min-width: 0;
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.ffp__group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
}

.ffp__label {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

.ffp__actions {
  display: flex;
  justify-content: flex-end;
}
</style>

<style>
/* 面板內的分類 chips 改為換行，不再貼齊螢幕邊橫捲 */
.ffp .cat-chips.cat-chips {
  flex-wrap: wrap;
  margin-inline: 0;
  padding-inline: 0;
  overflow: visible;
}
</style>
