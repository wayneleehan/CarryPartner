<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { searchTags } from '@/api/profile'
import type { TagCategory, TagKind, TagRef, UserTag } from '@/api/types'
import { TAG_CATEGORY_LABELS } from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TagChip from '@/components/ui/TagChip.vue'
import TextField from '@/components/ui/TextField.vue'

const DEBOUNCE_MS = 250
const SUGGEST_LIMIT = 8
const NAME_MAX = 40

type ChipKind = 'have' | 'want' | 'trait' | 'need'

const props = withDefaults(
  defineProps<{
    /** 區塊小標；省略時不顯示（群組內只有一個區塊時用） */
    title?: string
    /** 可選的類別；多於一個時顯示類別選擇（想學的項目） */
    categories: TagCategory[]
    kind: TagKind
    /** 已加入、且屬於此區塊的標籤（呼叫端先依 kind 與類別過濾） */
    userTags: UserTag[]
    /** 預設標籤清單（單一類別區塊使用） */
    presets?: string[]
    /** quick：未加入的預設標籤點一下加入；toggle：預設標籤點一下切換（需求標籤） */
    presetMode?: 'quick' | 'toggle'
    busy?: boolean
  }>(),
  { title: '', presets: () => [], presetMode: 'quick', busy: false },
)

const emit = defineEmits<{
  add: [payload: { name: string; category: TagCategory }]
  preset: [name: string]
  edit: [tag: UserTag]
  remove: [tag: UserTag]
}>()

const selectedCategory = ref<TagCategory>(props.categories[0] as TagCategory)
const multiCategory = computed(() => props.categories.length > 1)
const categoryOptions = computed(() =>
  props.categories.map((value) => ({ value, label: TAG_CATEGORY_LABELS[value] })),
)
// ChipGroup 單選：取消選取時保留目前類別，避免被清空
const categoryValue = computed<string[]>({
  get: () => [selectedCategory.value],
  set: (next) => {
    selectedCategory.value = (next[0] as TagCategory | undefined) ?? selectedCategory.value
  },
})

const presetKind = computed<ChipKind>(() => {
  const first = props.categories[0]
  if (first === 'trait') return 'trait'
  if (first === 'need') return 'need'
  return props.kind
})

function chipKindOf(tag: UserTag): ChipKind {
  if (tag.tag.category === 'trait') return 'trait'
  if (tag.tag.category === 'need') return 'need'
  return tag.kind
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

function hasPreset(name: string): boolean {
  return props.userTags.some((tag) => sameName(tag.tag.name, name))
}

const quickPresets = computed(() =>
  props.presetMode === 'quick' ? props.presets.filter((name) => !hasPreset(name)) : [],
)

const togglePresets = computed(() =>
  props.presetMode === 'toggle'
    ? props.presets.map((name) => ({ name, on: hasPreset(name) }))
    : [],
)

// toggle 模式下，預設標籤已在上方切換區呈現，這裡只列自訂的
const listedTags = computed(() =>
  props.presetMode === 'toggle'
    ? props.userTags.filter((tag) => !props.presets.some((p) => sameName(p, tag.tag.name)))
    : props.userTags,
)

// ----- 新增（輸入框＋自動完成） -----
const query = ref('')
const suggestions = ref<TagRef[]>([])
const localError = ref('')
// 注音／日文輸入法組字中不送出自動完成查詢，等 compositionend 再查
const composing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let seq = 0

async function runSearch(): Promise<void> {
  if (composing.value) return
  const q = query.value.trim()
  const current = ++seq
  if (!q) {
    suggestions.value = []
    return
  }
  try {
    const found = await searchTags({ category: selectedCategory.value, q, limit: SUGGEST_LIMIT })
    if (current !== seq) return
    // 已在此區塊的標籤不再建議
    suggestions.value = found.filter(
      (item) => !props.userTags.some((tag) => tag.tag.id === item.id),
    )
  } catch {
    if (current === seq) suggestions.value = []
  }
}

function scheduleSearch(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = undefined
    void runSearch()
  }, DEBOUNCE_MS)
}

watch([query, selectedCategory], scheduleSearch)

function onCompositionStart(): void {
  composing.value = true
}

function onCompositionEnd(): void {
  composing.value = false
  scheduleSearch()
}

// Enter 送出；組字中（isComposing 或 keyCode 229）交給輸入法，不送出
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  submit()
}

onBeforeUnmount(() => {
  if (timer !== undefined) clearTimeout(timer)
})

function resetInput(): void {
  query.value = ''
  suggestions.value = []
  localError.value = ''
}

function submit(): void {
  const name = query.value.trim()
  if (!name || props.busy) return
  if (Array.from(name).length > NAME_MAX) {
    localError.value = `標籤名稱最多 ${NAME_MAX} 字`
    return
  }
  const cat = selectedCategory.value
  const duplicate = props.userTags.some(
    (tag) => tag.tag.category === cat && sameName(tag.tag.name, name),
  )
  if (duplicate) {
    localError.value = '這個標籤已經在你的清單中'
    return
  }
  emit('add', { name, category: cat })
  resetInput()
}

function pickSuggestion(tag: TagRef): void {
  emit('add', { name: tag.name, category: tag.category })
  resetInput()
}

watch(query, () => {
  if (localError.value) localError.value = ''
})
</script>

<template>
  <section class="tag-section">
    <header v-if="title" class="tag-section__head">
      <h3 class="tag-section__title h3">{{ title }}</h3>
    </header>

    <div v-if="multiCategory" class="tag-section__cats">
      <p class="tag-section__sub">類別</p>
      <ChipGroup v-model="categoryValue" :options="categoryOptions" />
    </div>

    <div v-if="presetMode === 'quick' && quickPresets.length" class="tag-section__presets">
      <p class="tag-section__sub">快速加入</p>
      <ul class="tag-list" aria-label="快速加入的預設標籤">
        <li v-for="name in quickPresets" :key="name" class="tag-item">
          <TagChip
            :label="name"
            :kind="presetKind"
            @click="emit('preset', name)"
          />
        </li>
      </ul>
    </div>

    <div v-if="presetMode === 'toggle' && togglePresets.length" class="tag-section__presets">
      <p class="tag-section__sub">點選切換</p>
      <ul class="tag-list" aria-label="預設標籤">
        <li v-for="item in togglePresets" :key="item.name" class="tag-item">
          <TagChip
            :label="item.name"
            :kind="presetKind"
            :selected="item.on"
            @click="emit('preset', item.name)"
          />
        </li>
      </ul>
    </div>

    <div v-if="listedTags.length" class="tag-section__mine">
      <p class="tag-section__sub">{{ presetMode === 'toggle' ? '自訂項目' : '已加入' }}</p>
      <ul class="tag-list" :aria-label="`${title || '已加入'}的標籤`">
        <li v-for="tag in listedTags" :key="tag.id" class="tag-item">
          <TagChip
            :label="tag.tag.name"
            :kind="chipKindOf(tag)"
            removable
            @click="emit('edit', tag)"
            @remove="emit('remove', tag)"
          />
          <span v-if="tag.note" class="tag-item__note">{{ tag.note }}</span>
        </li>
      </ul>
    </div>

    <form class="tag-section__form" @submit.prevent="submit">
      <!-- 寫入中不停用輸入框（保留焦點與已輸入的文字），只停用送出鈕 -->
      <TextField
        v-model="query"
        label="新增標籤"
        placeholder="輸入名稱，例如：Python"
        :maxlength="NAME_MAX"
        :error="localError"
        autocomplete="off"
        @keydown="onKeydown"
        @compositionstart="onCompositionStart"
        @compositionend="onCompositionEnd"
      />
      <PillButton type="submit" :disabled="busy || !query.trim()">加入</PillButton>
    </form>

    <ul v-if="suggestions.length" class="tag-section__suggest" aria-label="標籤建議">
      <li v-for="item in suggestions" :key="item.id">
        <button
          type="button"
          class="tag-section__option"
          @click="pickSuggestion(item)"
        >
          {{ item.name }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tag-section {
  display: grid;
  gap: 14px;
  min-width: 0;
}

.tag-section__title {
  margin: 0;
}

.tag-section__sub {
  margin: 0 0 8px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.tag-section__presets,
.tag-section__mine,
.tag-section__cats {
  min-width: 0;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tag-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
}

.tag-item__note {
  max-width: 100%;
  padding-left: 2px;
  font-size: 12px;
  color: var(--muted);
  overflow-wrap: anywhere;
}

.tag-section__form {
  display: flex;
  align-items: flex-end;
  gap: 10px;
}

.tag-section__form > :first-child {
  flex: 1 1 auto;
  min-width: 0;
}

.tag-section__form :deep(.field) {
  min-width: 0;
}

.tag-section__suggest {
  margin: -6px 0 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
  box-shadow: var(--shadow-2);
  overflow: hidden;
}

.tag-section__option {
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
  .tag-section__option:hover {
    background: var(--fill);
  }
}
</style>
