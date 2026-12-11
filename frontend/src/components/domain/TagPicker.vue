<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { searchTags } from '@/api/profile'
import type { TagCategory, TagInput, TagRef } from '@/api/types'
import { TAG_CATEGORY_LABELS } from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import TextField from '@/components/ui/TextField.vue'
import TagChip from '@/components/ui/TagChip.vue'

const DEBOUNCE_MS = 250
const SUGGEST_LIMIT = 8
// 標籤名稱 1–40 字（spec §7.2：超過或空白回 422 invalid_tag_name）
const NAME_MAX = 40

const props = withDefaults(
  defineProps<{
    modelValue: TagInput[]
    allowedCategories: TagCategory[]
    max?: number
  }>(),
  { max: 10 },
)

const emit = defineEmits<{
  'update:modelValue': [value: TagInput[]]
}>()

const category = ref<TagCategory | null>(props.allowedCategories[0] ?? null)
watch(
  () => props.allowedCategories,
  (list) => {
    if (!category.value || !list.includes(category.value)) {
      category.value = list[0] ?? null
    }
  },
)

const categoryOptions = computed(() =>
  props.allowedCategories.map((value) => ({ value, label: TAG_CATEGORY_LABELS[value] })),
)

// ChipGroup 單選：取消選取時保留原類別，避免類別被清空
const categoryValue = computed<string[]>({
  get: () => (category.value ? [category.value] : []),
  set: (next) => {
    category.value = (next[0] as TagCategory | undefined) ?? category.value
  },
})

const query = ref('')
const suggestions = ref<TagRef[]>([])
const full = computed(() => props.modelValue.length >= props.max)

let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0

async function runSearch(): Promise<void> {
  const q = query.value.trim()
  const cat = category.value
  const current = ++seq
  if (!q || !cat) {
    suggestions.value = []
    return
  }
  try {
    const result = await searchTags({ category: cat, q, limit: SUGGEST_LIMIT })
    if (current === seq) suggestions.value = result
  } catch {
    if (current === seq) suggestions.value = []
  }
}

watch([query, category], () => {
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    void runSearch()
  }, DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  if (timer !== undefined) clearTimeout(timer)
})

function isDuplicate(name: string, cat: TagCategory): boolean {
  const key = name.toLocaleLowerCase()
  return props.modelValue.some(
    (tag) => tag.category === cat && tag.name.toLocaleLowerCase() === key,
  )
}

function addTag(name: string, cat: TagCategory): void {
  const trimmed = name.trim()
  if (!trimmed || Array.from(trimmed).length > NAME_MAX || full.value) return
  if (!isDuplicate(trimmed, cat)) {
    emit('update:modelValue', [...props.modelValue, { name: trimmed, category: cat }])
  }
  query.value = ''
  suggestions.value = []
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  // 輸入法組字中的 Enter 是確定選字，不是加入標籤
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (category.value) addTag(query.value, category.value)
}

function removeAt(index: number): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((_, i) => i !== index),
  )
}

function chipKind(cat: TagCategory): 'have' | 'trait' | 'need' {
  if (cat === 'trait') return 'trait'
  if (cat === 'need') return 'need'
  return 'have'
}
</script>

<template>
  <div class="tag-picker">
    <fieldset class="tag-picker__cats">
      <legend class="tag-picker__label">標籤類別</legend>
      <ChipGroup v-model="categoryValue" :options="categoryOptions" />
    </fieldset>

    <div v-if="modelValue.length" class="tag-picker__selected">
      <TagChip
        v-for="(tag, index) in modelValue"
        :key="`${tag.category}:${tag.name}`"
        :label="tag.name"
        :kind="chipKind(tag.category)"
        size="sm"
        removable
        @remove="removeAt(index)"
      />
    </div>

    <div class="tag-picker__input">
      <TextField
        v-model="query"
        label="標籤名稱"
        placeholder="輸入後按 Enter 加入"
        :disabled="full || !category"
        :maxlength="NAME_MAX"
        @keydown="onKeydown"
      />

      <ul v-if="suggestions.length" class="tag-picker__suggest" aria-label="標籤建議">
        <li v-for="item in suggestions" :key="item.id">
          <button type="button" class="tag-picker__option" @click="addTag(item.name, item.category)">
            {{ item.name }}
          </button>
        </li>
      </ul>

      <p v-if="full" class="tag-picker__hint">最多 {{ max }} 個標籤</p>
    </div>
  </div>
</template>

<style scoped>
.tag-picker {
  display: grid;
  gap: 12px;
  min-width: 0;
  color: var(--ink);
}

.tag-picker__cats {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.tag-picker__label {
  margin-bottom: 8px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.tag-picker__selected {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.tag-picker__input {
  position: relative;
}

.tag-picker__suggest {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
  box-shadow: var(--shadow-2);
  overflow: hidden;
}

.tag-picker__option {
  display: block;
  width: 100%;
  min-height: 44px;
  padding: var(--sp-3) var(--sp-4);
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

@media (hover: hover) and (pointer: fine) {
  .tag-picker__option:hover {
    background: var(--fill);
  }
}

.tag-picker__hint {
  margin: 4px 0 0;
  font-size: var(--fs-small);
  color: var(--muted);
}
</style>
