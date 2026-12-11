<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TagKind, UserTag, UserTagUpdateIn } from '@/api/types'
import { TAG_CATEGORY_LABELS } from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'

const NAME_MAX = 40
const NOTE_MAX = 100

const props = defineProps<{
  open: boolean
  tag: UserTag | null
  saving: boolean
  error: string
}>()

const emit = defineEmits<{
  close: []
  save: [patch: UserTagUpdateIn]
  remove: []
}>()

const name = ref('')
const note = ref('')
const kind = ref<TagKind>('have')
const attempted = ref(false)
// 刪除需要二段確認：第一次點擊只展開確認列
const confirmingDelete = ref(false)

// trait 只能 have、need 只能 want，這兩類不提供 kind 選項
const kindLocked = computed(
  () => props.tag?.tag.category === 'trait' || props.tag?.tag.category === 'need',
)
const kindOptions = [
  { value: 'have', label: '我已具備' },
  { value: 'want', label: '我想學／想交流' },
]
const kindValue = computed<string[]>({
  get: () => [kind.value],
  set: (next) => {
    kind.value = (next[0] as TagKind | undefined) ?? kind.value
  },
})

watch(
  () => props.tag,
  (tag) => {
    name.value = tag?.tag.name ?? ''
    note.value = tag?.note ?? ''
    kind.value = tag?.kind ?? 'have'
    attempted.value = false
    confirmingDelete.value = false
  },
  { immediate: true },
)

const trimmedName = computed(() => name.value.trim())
const nameError = computed(() => (attempted.value && !trimmedName.value ? '請輸入標籤名稱' : ''))

function submit(): void {
  const tag = props.tag
  if (!tag || props.saving) return
  attempted.value = true
  if (!trimmedName.value) return

  // 只送出有變動的欄位
  const patch: UserTagUpdateIn = {}
  if (trimmedName.value !== tag.tag.name) patch.name = trimmedName.value
  if (note.value.trim() !== tag.note) patch.note = note.value.trim()
  if (!kindLocked.value && kind.value !== tag.kind) patch.kind = kind.value

  if (Object.keys(patch).length === 0) {
    emit('close')
    return
  }
  emit('save', patch)
}
</script>

<template>
  <Modal :open="open" title="編輯標籤" @close="emit('close')">
    <form v-if="tag" class="tag-edit" novalidate @submit.prevent="submit">
      <p class="tag-edit__cat">{{ TAG_CATEGORY_LABELS[tag.tag.category] }}</p>

      <TextField
        v-model="name"
        label="標籤名稱"
        required
        :maxlength="NAME_MAX"
        :error="nameError"
      />

      <TextField
        v-model="note"
        label="備註"
        placeholder="選填"
        hint="例如：成績 A、N2 程度"
        :maxlength="NOTE_MAX"
      />

      <div v-if="!kindLocked" class="tag-edit__kind">
        <p class="tag-edit__label">類型</p>
        <ChipGroup v-model="kindValue" :options="kindOptions" />
      </div>

      <p v-if="error" class="tag-edit__error" role="alert">{{ error }}</p>

      <div class="tag-edit__actions">
        <PillButton type="submit" variant="solid" :loading="saving">儲存</PillButton>
        <PillButton
          v-if="!confirmingDelete"
          variant="ghost"
          :disabled="saving"
          @click="confirmingDelete = true"
        >
          刪除標籤
        </PillButton>
      </div>

      <div v-if="confirmingDelete" class="tag-edit__confirm" role="group" aria-label="確認刪除">
        <p class="tag-edit__confirm-text">確定要刪除「{{ tag.tag.name }}」嗎？</p>
        <div class="tag-edit__actions">
          <PillButton variant="outline" size="sm" :disabled="saving" @click="emit('remove')">
            確認刪除
          </PillButton>
          <PillButton variant="ghost" size="sm" @click="confirmingDelete = false">取消</PillButton>
        </div>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.tag-edit {
  display: grid;
  gap: 18px;
  min-width: 0;
}

.tag-edit__cat {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.tag-edit__label {
  margin: 0 0 8px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.tag-edit__error {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--danger);
}

.tag-edit__confirm {
  display: grid;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.tag-edit__confirm-text {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink);
}

.tag-edit__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
</style>
