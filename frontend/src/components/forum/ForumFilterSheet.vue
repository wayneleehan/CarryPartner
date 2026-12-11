<script setup lang="ts">
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import PillButton from '@/components/ui/PillButton.vue'

// 論壇篩選 sheet（redesign-v2 §4）：子分類、形式、招募狀態、排序。每次點選立即套用。
interface FilterGroup {
  key: string
  label: string
  options: { value: string; label: string }[]
}

const props = defineProps<{
  open: boolean
  groups: FilterGroup[]
  modelValue: Record<string, string>
}>()

const emit = defineEmits<{
  close: []
  'update:modelValue': [value: Record<string, string>]
}>()

function onGroup(key: string, next: string[]): void {
  emit('update:modelValue', { ...props.modelValue, [key]: next[0] ?? '' })
}

function clearAll(): void {
  emit(
    'update:modelValue',
    Object.fromEntries(props.groups.map((g) => [g.key, ''])),
  )
}
</script>

<template>
  <BottomSheet :open="open" label="篩選貼文" @close="emit('close')">
    <div class="ffs">
      <h2 class="ffs__title">篩選</h2>
      <section v-for="group in groups" :key="group.key" class="ffs__group">
        <h3 class="ffs__label">{{ group.label }}</h3>
        <ChipGroup
          :options="group.options"
          :model-value="modelValue[group.key] ? [modelValue[group.key]] : []"
          @update:model-value="onGroup(group.key, $event)"
        />
      </section>
      <div class="ffs__actions">
        <PillButton variant="ghost" @click="clearAll">清除篩選</PillButton>
        <PillButton variant="solid" @click="emit('close')">完成</PillButton>
      </div>
    </div>
  </BottomSheet>
</template>

<style scoped>
.ffs {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  padding-top: var(--sp-2);
}

.ffs__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
}

.ffs__group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.ffs__label {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

.ffs__actions {
  display: flex;
  justify-content: space-between;
  gap: var(--sp-3);
  padding-top: var(--sp-2);
}
</style>
