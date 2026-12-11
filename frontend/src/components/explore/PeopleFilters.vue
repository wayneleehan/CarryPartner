<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import {
  COLLAB_MODE_LABELS,
  EXPLORE_TOPICS,
  GRADES,
  NEED_PRESETS,
  TIME_SLOT_LABELS,
} from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { clampText, type FilterValues } from './helpers'

// 人物篩選表單（放在 BottomSheet 內）。所有條件先寫進草稿，按「套用條件」才以
// update:values 一次送出；不直接改 URL，由頁面決定如何寫入 query。
const props = defineProps<{ values: FilterValues }>()
const emit = defineEmits<{ 'update:values': [values: FilterValues] }>()

const TEXT_FIELDS = [
  { key: 'q', label: '關鍵字', placeholder: '名字、學校或任何關鍵字' },
  { key: 'course', label: '課程', placeholder: '例如 初級會計' },
  { key: 'skill', label: '技能', placeholder: '例如 Python' },
  { key: 'interest', label: '興趣', placeholder: '例如 攝影' },
  { key: 'language', label: '外語', placeholder: '例如 日文' },
  { key: 'school', label: '學校', placeholder: '例如 台灣大學' },
  { key: 'department', label: '科系', placeholder: '例如 資訊管理' },
] as const

type TextKey = (typeof TEXT_FIELDS)[number]['key']
type ChipKey = 'sort' | 'topic' | 'mode' | 'slot' | 'grade' | 'need'

const toOptions = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }))

const CHIP_GROUPS: { key: ChipKey; label: string; options: { value: string; label: string }[] }[] = [
  {
    key: 'sort',
    label: '排序',
    options: [
      { value: 'match', label: '媒合度' },
      { value: 'newest', label: '最新' },
    ],
  },
  {
    key: 'topic',
    label: '主題',
    options: EXPLORE_TOPICS.map((t) => ({ value: t.key, label: t.title })),
  },
  { key: 'mode', label: '合作方式', options: toOptions(COLLAB_MODE_LABELS) },
  { key: 'slot', label: '可配合時段', options: toOptions(TIME_SLOT_LABELS) },
  { key: 'grade', label: '年級', options: GRADES.map((g) => ({ value: g, label: g })) },
  {
    key: 'need',
    label: '需求快選',
    options: NEED_PRESETS.map((p) => ({ value: p, label: p })),
  },
]

type Draft = Record<TextKey | ChipKey, string>
const ALL_KEYS = [...TEXT_FIELDS.map((f) => f.key), ...CHIP_GROUPS.map((g) => g.key)]

function toDraft(values: FilterValues): Draft {
  const out = {} as Draft
  for (const key of ALL_KEYS) out[key] = values[key] ?? ''
  if (!out.sort) out.sort = 'match'
  return out
}

const draft = reactive<Draft>(toDraft(props.values))
// 外部改變（例如清除條件、URL 變動）時整份草稿重設
watch(
  () => props.values,
  (next) => Object.assign(draft, toDraft(next)),
)

function chipValue(key: ChipKey): string[] {
  return draft[key] ? [draft[key]] : []
}

function setChip(key: ChipKey, value: string[]): void {
  // 排序一定要有值：再點一次已選項不取消，維持預設「媒合度」
  draft[key] = value[0] ?? (key === 'sort' ? 'match' : '')
}

const hasFilters = computed(() =>
  Object.entries(props.values).some(([key, v]) => Boolean(v) && !(key === 'sort' && v === 'match')),
)

function onApply(): void {
  const next: FilterValues = {}
  for (const f of TEXT_FIELDS) {
    const v = clampText(draft[f.key])
    if (v) next[f.key] = v
  }
  for (const g of CHIP_GROUPS) {
    const v = draft[g.key]
    if (v && !(g.key === 'sort' && v === 'match')) next[g.key] = v
  }
  emit('update:values', next)
}

function clearAll(): void {
  emit('update:values', {})
}
</script>

<template>
  <form class="people-filters" role="search" @submit.prevent="onApply">
    <TextField
      v-for="f in TEXT_FIELDS.slice(0, 1)"
      :key="f.key"
      v-model="draft[f.key]"
      :name="f.key"
      :label="f.label"
      :placeholder="f.placeholder"
      :maxlength="50"
    />

    <fieldset v-for="g in CHIP_GROUPS" :key="g.key" class="people-filters__group">
      <legend class="people-filters__label">{{ g.label }}</legend>
      <ChipGroup
        :options="g.options"
        :model-value="chipValue(g.key)"
        :aria-label="g.label"
        @update:model-value="setChip(g.key, $event)"
      />
    </fieldset>

    <div class="people-filters__fields">
      <TextField
        v-for="f in TEXT_FIELDS.slice(1)"
        :key="f.key"
        v-model="draft[f.key]"
        :name="f.key"
        :label="f.label"
        :placeholder="f.placeholder"
        :maxlength="50"
      />
    </div>

    <div class="people-filters__actions">
      <PillButton v-if="hasFilters" variant="ghost" @click="clearAll">清除條件</PillButton>
      <PillButton variant="solid" type="submit">套用條件</PillButton>
    </div>
  </form>
</template>

<style scoped>
.people-filters {
  display: grid;
  gap: var(--sp-5);
}

.people-filters__group {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.people-filters__label {
  margin-bottom: var(--sp-2);
  padding: 0;
  color: var(--ink-2);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.people-filters__fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-4) var(--gap);
}

.people-filters__actions {
  position: sticky;
  bottom: 0;
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-3);
  padding-top: var(--sp-3);
  background: var(--surface);
}

@media (max-width: 479px) {
  .people-filters__fields {
    grid-template-columns: minmax(0, 1fr);
  }

  .people-filters__actions > * {
    flex: 1;
  }
}
</style>
