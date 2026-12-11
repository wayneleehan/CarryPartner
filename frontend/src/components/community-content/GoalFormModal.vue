<script setup lang="ts">
import { ref, watch } from 'vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'
import type { GoalCreateIn } from '@/api/types'

const TITLE_MAX = 100
const ITEM_MAX = 100
const ITEMS_MAX = 30

const props = defineProps<{
  open: boolean
  saving: boolean
}>()

const emit = defineEmits<{
  close: []
  submit: [payload: GoalCreateIn]
}>()

const title = ref('')
const description = ref('')
const dueDate = ref('')
const itemsText = ref('')
const titleError = ref('')
const itemsError = ref('')

watch(
  () => props.open,
  (open) => {
    if (!open) return
    title.value = ''
    description.value = ''
    dueDate.value = ''
    itemsText.value = ''
    titleError.value = ''
    itemsError.value = ''
  },
)

/** 一行一項；去除空白行。 */
function parseItems(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function onSubmit(): void {
  if (props.saving) return
  const t = title.value.trim()
  const items = parseItems(itemsText.value)
  titleError.value = t ? '' : '請輸入目標名稱'
  if (items.length > ITEMS_MAX) {
    itemsError.value = `項目最多 ${ITEMS_MAX} 個`
  } else if (items.some((item) => item.length > ITEM_MAX)) {
    itemsError.value = `每個項目最多 ${ITEM_MAX} 字`
  } else {
    itemsError.value = ''
  }
  if (titleError.value || itemsError.value) return
  emit('submit', {
    title: t,
    description: description.value.trim(),
    due_date: dueDate.value || null,
    items,
  })
}
</script>

<template>
  <Modal :open="open" title="建立目標" @close="emit('close')">
    <form class="goal-form" novalidate @submit.prevent="onSubmit">
      <TextField v-model="title" label="目標名稱" :maxlength="TITLE_MAX" required :error="titleError" />
      <TextArea
        v-model="description"
        label="說明"
        :rows="3"
        placeholder="例如：期中考前完成初級會計 Ch1–Ch6"
      />
      <TextField v-model="dueDate" label="截止日" type="date" />
      <TextArea
        v-model="itemsText"
        label="待完成項目"
        :rows="6"
        :error="itemsError"
        hint="一行一項，最多 30 項，可之後再新增。"
        placeholder="Ch1 會計恆等式&#10;Ch2 分錄與過帳"
      />
      <div class="goal-form__actions">
        <PillButton variant="outline" size="md" @click="emit('close')">取消</PillButton>
        <PillButton type="submit" variant="outline" size="md" :loading="saving">建立目標</PillButton>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.goal-form {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.goal-form__actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 12px;
}
</style>
