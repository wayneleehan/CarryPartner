<script setup lang="ts">
import { computed, ref } from 'vue'
import { PhCheck, PhSlidersHorizontal } from '@phosphor-icons/vue'
import BottomSheet from './BottomSheet.vue'
import PillButton from './PillButton.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
interface FilterOption {
  value: string
  label: string
}

interface FilterGroup {
  key: string
  label: string
  options: FilterOption[]
  multiple?: boolean
}

type FilterValue = string | string[]

const props = defineProps<{
  groups: FilterGroup[]
  modelValue: Record<string, FilterValue>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, FilterValue>]
}>()

function isSelected(group: FilterGroup, value: string): boolean {
  const current = props.modelValue[group.key]
  if (group.multiple) return Array.isArray(current) && current.includes(value)
  return current === value
}

/**
 * 單選：再點一次已選項＝取消（值變成 ''）。多選：切換加入／移除。
 * 一律 emit 新物件，不修改傳入的 modelValue。
 */
function toggle(group: FilterGroup, value: string): void {
  const current = props.modelValue[group.key]
  let next: FilterValue
  if (group.multiple) {
    const list = Array.isArray(current) ? current : []
    next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value]
  } else {
    next = current === value ? '' : value
  }
  emit('update:modelValue', { ...props.modelValue, [group.key]: next })
}

/** 手機：收成一顆「篩選」按鈕，點開 BottomSheet；桌機：chip 列 */
const isNarrow = useMediaQuery('(max-width: 767px)')
const sheetOpen = ref(false)

const activeCount = computed(
  () =>
    props.groups.filter((g) => {
      const v = props.modelValue[g.key]
      return Array.isArray(v) ? v.length > 0 : Boolean(v)
    }).length,
)
</script>

<template>
  <div class="filter-bar">
    <template v-if="isNarrow">
      <PillButton size="sm" class="filter-bar__trigger" @click="sheetOpen = true">
        <PhSlidersHorizontal :size="16" aria-hidden="true" />
        篩選<span v-if="activeCount" class="filter-bar__badge">{{ activeCount }}</span>
      </PillButton>
      <BottomSheet :open="sheetOpen" label="篩選" @close="sheetOpen = false">
        <div class="filter-bar__sheet">
          <div v-for="group in groups" :key="group.key" class="filter-bar__group">
            <span class="filter-bar__label">{{ group.label }}</span>
            <div class="filter-bar__options" role="group" :aria-label="group.label">
              <button
                v-for="opt in group.options"
                :key="opt.value"
                type="button"
                class="filter-bar__option"
                :class="{ 'is-on': isSelected(group, opt.value) }"
                :aria-pressed="isSelected(group, opt.value)"
                @click="toggle(group, opt.value)"
              >
                <PhCheck v-if="isSelected(group, opt.value)" :size="12" weight="bold" aria-hidden="true" />{{ opt.label }}
              </button>
            </div>
          </div>
          <PillButton variant="solid" @click="sheetOpen = false">完成</PillButton>
        </div>
      </BottomSheet>
    </template>
    <template v-else>
      <div v-for="group in groups" :key="group.key" class="filter-bar__group">
        <span class="filter-bar__label">{{ group.label }}</span>
        <div class="filter-bar__options" role="group" :aria-label="group.label">
          <button
            v-for="opt in group.options"
            :key="opt.value"
            type="button"
            class="filter-bar__option"
            :class="{ 'is-on': isSelected(group, opt.value) }"
            :aria-pressed="isSelected(group, opt.value)"
            @click="toggle(group, opt.value)"
          >
            <PhCheck v-if="isSelected(group, opt.value)" :size="12" weight="bold" aria-hidden="true" />{{ opt.label }}
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3) var(--sp-6);
}

.filter-bar__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.filter-bar__label {
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

.filter-bar__options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.filter-bar__option {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 36px;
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
  transition:
    background-color var(--dur-fast) ease,
    transform var(--dur-press) var(--ease-out);
}

.filter-bar__option::after {
  content: '';
  position: absolute;
  inset: -4px 0;
}

.filter-bar__option:active {
  transform: scale(0.97);
}

/* 選中：薄荷底＋ink 邊框＋✓＋字 600 */
.filter-bar__option.is-on {
  background: var(--mint-1);
  border-color: var(--ink);
  font-weight: var(--fw-semibold);
}

@media (hover: hover) and (pointer: fine) {
  .filter-bar__option:not(.is-on):hover {
    background: var(--fill-strong);
  }
}

.filter-bar__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--on-ink);
  font-size: var(--fs-xs);
}

/* sheet 內：群組直向堆疊 */
.filter-bar__sheet {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  padding-top: var(--sp-2);
}

.filter-bar__sheet .filter-bar__group {
  flex-direction: column;
  align-items: flex-start;
}
</style>
