<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'
import type { Announcement, AnnouncementIn } from '@/api/types'

const TITLE_MAX = 100

const props = defineProps<{
  open: boolean
  /** null 表示新增；有值表示編輯 */
  editing: Announcement | null
  saving: boolean
}>()

const emit = defineEmits<{
  close: []
  submit: [payload: AnnouncementIn]
}>()

const title = ref('')
const body = ref('')
const isPinned = ref(false)
const titleError = ref('')
const bodyError = ref('')

const heading = computed(() => (props.editing ? '編輯公告' : '新增公告'))

// 每次打開時依新增／編輯目標重設表單
watch(
  () => props.open,
  (open) => {
    if (!open) return
    title.value = props.editing?.title ?? ''
    body.value = props.editing?.body ?? ''
    isPinned.value = props.editing?.is_pinned ?? false
    titleError.value = ''
    bodyError.value = ''
  },
)

function onSubmit(): void {
  if (props.saving) return
  const t = title.value.trim()
  const b = body.value.trim()
  titleError.value = t ? '' : '請輸入標題'
  bodyError.value = b ? '' : '請輸入內容'
  if (titleError.value || bodyError.value) return
  emit('submit', { title: t, body: b, is_pinned: isPinned.value })
}
</script>

<template>
  <Modal :open="open" :title="heading" @close="emit('close')">
    <form class="announcement-form" novalidate @submit.prevent="onSubmit">
      <TextField
        v-model="title"
        label="標題"
        :maxlength="TITLE_MAX"
        required
        :error="titleError"
      />
      <TextArea
        v-model="body"
        label="內容"
        :rows="6"
        required
        :error="bodyError"
        placeholder="可貼上學習資料或活動連結"
      />
      <label class="announcement-form__pin">
        <input v-model="isPinned" type="checkbox" />
        <span>置頂這則公告</span>
      </label>
      <div class="announcement-form__actions">
        <PillButton variant="outline" size="md" @click="emit('close')">取消</PillButton>
        <PillButton type="submit" variant="outline" size="md" :loading="saving">
          {{ editing ? '儲存' : '發布' }}
        </PillButton>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.announcement-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.announcement-form__pin {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  color: var(--ink);
  cursor: pointer;
}

.announcement-form__pin input {
  width: 18px;
  height: 18px;
  accent-color: var(--ink);
}

.announcement-form__actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}
</style>
