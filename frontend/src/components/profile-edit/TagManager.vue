<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { addMyTag, deleteMyTag, listMyTags, updateMyTag } from '@/api/profile'
import { ApiError } from '@/api/errors'
import type { TagCategory, TagKind, UserTag, UserTagUpdateIn } from '@/api/types'
import { NEED_PRESETS, PRESET_TAGS, TAG_CATEGORY_LABELS, TAG_CATEGORY_ORDER } from '@/constants'
import { useToastStore } from '@/stores/toast'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TagCategorySection from './TagCategorySection.vue'
import TagEditModal from './TagEditModal.vue'

type TagGroup = 'have' | 'want' | 'need'

// 想學／想交流可選的類別（trait 只能 have、need 有自己的區塊）
const WANT_CATEGORIES: TagCategory[] = ['course', 'skill', 'language', 'sport', 'interest']
const NEED_ONLY: TagCategory[] = ['need']

withDefaults(defineProps<{ groups?: TagGroup[] }>(), {
  groups: () => ['have', 'want', 'need'],
})

// loaded：初次載入完成（父層只同步資料）；change：新增／修改／刪除後（父層可再刷新 auth）
const emit = defineEmits<{
  loaded: [tags: UserTag[]]
  change: [tags: UserTag[]]
}>()

const toast = useToastStore()

const tags = ref<UserTag[]>([])
const loading = ref(true)
const loadError = ref('')
// 進行中的寫入動作（點兩下不會送出兩次）
const inFlight = new Set<string>()
const pending = ref(0)
const busy = computed(() => pending.value > 0)

const editing = ref<UserTag | null>(null)
const editSaving = ref(false)
const editError = ref('')

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.detail : '發生錯誤，請稍後再試'
}

function notifyError(err: unknown): void {
  if (err instanceof ApiError && err.code === 'tag_exists') {
    toast.push({ text: '這個標籤已經在你的清單中', kind: 'error' })
    return
  }
  toast.push({ text: errorMessage(err), kind: 'error' })
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    tags.value = await listMyTags()
    emit('loaded', tags.value)
  } catch (err) {
    loadError.value = errorMessage(err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})

// 寫入動作的共用包裝：同 key 進行中直接略過；失敗顯示 toast
async function run<T>(key: string, action: () => Promise<T>): Promise<T | undefined> {
  if (inFlight.has(key)) return undefined
  inFlight.add(key)
  pending.value++
  try {
    return await action()
  } catch (err) {
    notifyError(err)
    return undefined
  } finally {
    inFlight.delete(key)
    pending.value--
  }
}

async function addTag(category: TagCategory, kind: TagKind, rawName: string): Promise<void> {
  const name = rawName.trim()
  if (!name) return
  const exists = tags.value.some(
    (t) => t.kind === kind && t.tag.category === category && sameName(t.tag.name, name),
  )
  if (exists) {
    toast.push({ text: '這個標籤已經在你的清單中', kind: 'info' })
    return
  }
  const created = await run(`add:${kind}:${category}:${name.toLocaleLowerCase()}`, () =>
    addMyTag({ name, category, kind }),
  )
  if (created) {
    tags.value = [...tags.value, created]
    emit('change', tags.value)
  }
}

async function removeTag(target: UserTag): Promise<void> {
  const removed = await run(`del:${target.id}`, async () => {
    await deleteMyTag(target.id)
    return true
  })
  if (removed) {
    tags.value = tags.value.filter((t) => t.id !== target.id)
    emit('change', tags.value)
  }
}

// ----- 各區塊的資料 -----
const haveRows = computed(() =>
  TAG_CATEGORY_ORDER.map((category) => ({
    category,
    userTags: tags.value.filter((t) => t.kind === 'have' && t.tag.category === category),
  })),
)
const wantTags = computed(() =>
  tags.value.filter((t) => t.kind === 'want' && WANT_CATEGORIES.includes(t.tag.category)),
)
const needTags = computed(() => tags.value.filter((t) => t.tag.category === 'need'))

function togglePreset(name: string): void {
  const existing = needTags.value.find((t) => sameName(t.tag.name, name))
  if (existing) {
    void removeTag(existing)
  } else {
    void addTag('need', 'want', name)
  }
}

// ----- 編輯 Modal -----
function openEdit(target: UserTag): void {
  editError.value = ''
  editing.value = target
}

function closeEdit(): void {
  if (editSaving.value) return
  editing.value = null
}

async function saveEdit(patch: UserTagUpdateIn): Promise<void> {
  const target = editing.value
  if (!target || editSaving.value) return
  editSaving.value = true
  editError.value = ''
  try {
    // 改名稱時後端會換成新的 tag_id，所以用 user_tag id 對應替換
    const updated = await updateMyTag(target.id, patch)
    tags.value = tags.value.map((t) => (t.id === target.id ? updated : t))
    editing.value = null
    emit('change', tags.value)
  } catch (err) {
    editError.value =
      err instanceof ApiError && err.code === 'tag_exists'
        ? '這個標籤已經在你的清單中'
        : errorMessage(err)
  } finally {
    editSaving.value = false
  }
}

async function removeFromEdit(): Promise<void> {
  const target = editing.value
  if (!target) return
  editing.value = null
  await removeTag(target)
}
</script>

<template>
  <div class="tag-manager">
    <div v-if="loading" class="tag-manager__loading" aria-busy="true" aria-live="polite">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="tile" />
    </div>

    <EmptyState v-else-if="loadError" title="標籤載入失敗" :text="loadError">
      <template #action>
        <PillButton size="sm" @click="load">重新載入</PillButton>
      </template>
    </EmptyState>

    <template v-else>
      <section v-if="groups.includes('have')" class="card tag-manager__group">
        <SectionHeading title="我會的" :level="2" />
        <p class="tag-manager__lead">
          已修課程、專業技能、外語、運動、興趣與個人特質。點標籤可以修改名稱與備註。
        </p>
        <div class="tag-manager__stack">
          <TagCategorySection
            v-for="row in haveRows"
            :key="row.category"
            :title="TAG_CATEGORY_LABELS[row.category]"
            :categories="[row.category]"
            kind="have"
            :user-tags="row.userTags"
            :presets="PRESET_TAGS[row.category]"
            preset-mode="quick"
            :busy="busy"
            @add="(p) => addTag(p.category, 'have', p.name)"
            @preset="(name) => addTag(row.category, 'have', name)"
            @edit="openEdit"
            @remove="removeTag"
          />
        </div>
      </section>

      <section v-if="groups.includes('want')" class="card tag-manager__group">
        <SectionHeading title="我想學／想交流" :level="2" />
        <p class="tag-manager__lead">
          想學習的課程、技能，或想找交流對象的項目。
        </p>
        <TagCategorySection
          :categories="WANT_CATEGORIES"
          kind="want"
          :user-tags="wantTags"
          :busy="busy"
          @add="(p) => addTag(p.category, 'want', p.name)"
          @edit="openEdit"
          @remove="removeTag"
        />
      </section>

      <section v-if="groups.includes('need')" class="card tag-manager__group">
        <SectionHeading title="需求標籤" :level="2" />
        <p class="tag-manager__lead">
          你希望同學怎麼幫你？點選預設項目，或自己新增。
        </p>
        <TagCategorySection
          :categories="NEED_ONLY"
          kind="want"
          :user-tags="needTags"
          :presets="NEED_PRESETS"
          preset-mode="toggle"
          :busy="busy"
          @add="(p) => addTag('need', 'want', p.name)"
          @preset="togglePreset"
          @edit="openEdit"
          @remove="removeTag"
        />
      </section>
    </template>

    <TagEditModal
      :open="editing !== null"
      :tag="editing"
      :saving="editSaving"
      :error="editError"
      @close="closeEdit"
      @save="saveEdit"
      @remove="removeFromEdit"
    />
  </div>
</template>

<style scoped>
.tag-manager {
  display: grid;
  gap: var(--sp-4);
  min-width: 0;
}

.tag-manager__group {
  display: grid;
  gap: var(--sp-4);
  min-width: 0;
}

.tag-manager__lead {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.tag-manager__stack {
  display: grid;
  gap: var(--sp-5);
}

/* 類別之間用細線分隔，不再套卡片（卡片巢狀 ≤ 兩層） */
.tag-manager__stack > * + * {
  padding-top: var(--sp-5);
  border-top: 1px solid var(--line);
}

.tag-manager__loading {
  display: grid;
  gap: 12px;
}
</style>
