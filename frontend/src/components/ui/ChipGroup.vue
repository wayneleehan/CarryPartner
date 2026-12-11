<script setup lang="ts">
import { PhCheck } from '@phosphor-icons/vue'

interface ChipOption {
  value: string
  label: string
}

const props = withDefaults(
  defineProps<{
    options: ChipOption[]
    modelValue: string[]
    multiple?: boolean
  }>(),
  { multiple: false },
)

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

function isOn(value: string): boolean {
  return props.modelValue.includes(value)
}

function toggle(value: string): void {
  if (props.multiple) {
    emit(
      'update:modelValue',
      isOn(value)
        ? props.modelValue.filter((v) => v !== value)
        : [...props.modelValue, value],
    )
    return
  }
  // 單選：再點一次取消
  emit('update:modelValue', isOn(value) ? [] : [value])
}
</script>

<template>
  <div class="chip-group" role="group">
    <button
      v-for="opt in props.options"
      :key="opt.value"
      type="button"
      class="chip"
      :class="{ 'is-on': isOn(opt.value) }"
      :aria-pressed="isOn(opt.value) ? 'true' : 'false'"
      @click="toggle(opt.value)"
    >
      <PhCheck v-if="isOn(opt.value)" :size="12" weight="bold" aria-hidden="true" />
      {{ opt.label }}
    </button>
  </div>
</template>

<style scoped>
/* 橫向可捲動、不換行 */
.chip-group {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  padding-block: 4px;
  margin-block: -4px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}

.chip-group::-webkit-scrollbar {
  display: none;
}

.chip {
  position: relative;
  flex: none;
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
  user-select: none;
  -webkit-user-select: none;
  transition:
    background-color var(--dur-fast) ease,
    transform var(--dur-press) var(--ease-out);
}

/* 觸控範圍擴張到 44px */
.chip::after {
  content: '';
  position: absolute;
  inset: -4px 0;
}

.chip:active {
  transform: scale(0.97);
}

@media (hover: hover) and (pointer: fine) {
  .chip:hover:not(.is-on) {
    background: var(--fill-strong);
  }
}

/* 選中：薄荷底＋ink 邊框＋✓＋字 600 */
.chip.is-on {
  background: var(--mint-1);
  border-color: var(--ink);
  font-weight: var(--fw-semibold);
}
</style>
