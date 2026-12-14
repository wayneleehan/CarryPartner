<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'
import type { CommunityCategory } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'

// 社群探索的「主題與篩選」：桌機放左側欄、手機收進左下角浮動按鈕的 sheet。
// 熱門主題就是分類篩選（不再另列一組「分類」chips，避免重複）。
interface FilterGroup {
  key: string
  label: string
  options: { value: string; label: string }[]
}

const props = defineProps<{
  counts: Partial<Record<CommunityCategory, number | null>>
  groups: FilterGroup[]
  modelValue: Record<string, string>
  hasActive: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, string>]
  clear: []
}>()

const CATEGORY_KEYS = Object.keys(COMMUNITY_CATEGORY_LABELS) as CommunityCategory[]

function countText(count: number | null | undefined): string {
  if (count === undefined) return '…'
  if (count === null) return '—'
  return String(count)
}

function setGroup(key: string, value: string): void {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function toggleTopic(key: CommunityCategory): void {
  setGroup('category', props.modelValue.category === key ? '' : key)
}
</script>

<template>
  <div class="cfl">
    <section class="cfl__group">
      <h2 class="cfl__label">熱門主題</h2>
      <ul class="cfl__topics">
        <li v-for="key in CATEGORY_KEYS" :key="key">
          <button
            type="button"
            class="topic"
            :class="{ 'is-on': modelValue.category === key }"
            :aria-pressed="modelValue.category === key ? 'true' : 'false'"
            @click="toggleTopic(key)"
          >
            <Emoji :name="key" :size="22" />
            <span class="topic__title">{{ COMMUNITY_CATEGORY_LABELS[key] }}</span>
            <PhCheck v-if="modelValue.category === key" :size="14" weight="bold" aria-hidden="true" />
            <span v-else class="topic__count">
              {{ countText(counts[key]) }}<span v-if="typeof counts[key] === 'number'" class="visually-hidden"> 個社群</span>
            </span>
          </button>
        </li>
      </ul>
    </section>

    <section v-for="group in groups" :key="group.key" class="cfl__group">
      <h2 class="cfl__label">{{ group.label }}</h2>
      <ChipGroup
        :options="group.options"
        :model-value="modelValue[group.key] ? [modelValue[group.key]] : []"
        @update:model-value="setGroup(group.key, $event[0] ?? '')"
      />
    </section>

    <PillButton v-if="hasActive" class="cfl__clear" variant="ghost" size="sm" @click="emit('clear')">
      清除篩選
    </PillButton>
  </div>
</template>

<style scoped>
.cfl {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  min-width: 0;
}

.cfl__group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
}

.cfl__label {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

.cfl__topics {
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.topic {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  width: 100%;
  min-height: 44px;
  padding: 6px var(--sp-3);
  font: inherit;
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  text-align: left;
  color: var(--ink);
  background: none;
  border: 0;
  border-radius: var(--r-md);
  cursor: pointer;
  transition: background-color var(--dur-fast) var(--ease-out);
}

.topic.is-on {
  font-weight: var(--fw-semibold);
  background: var(--mint-1);
}

.topic__title {
  flex: 1 1 auto;
  min-width: 0;
}

.topic__count {
  font-size: var(--fs-xs);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.cfl__clear {
  align-self: flex-start;
}

@media (hover: hover) and (pointer: fine) {
  .topic:not(.is-on):hover {
    background: var(--fill);
  }
}
</style>
