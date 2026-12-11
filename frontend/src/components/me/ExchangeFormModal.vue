<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { createExchange } from '@/api/calendar'
import { listConnections } from '@/api/invitations'
import { listEvents } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { ExchangeCreateIn } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SelectField from '@/components/ui/SelectField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const TITLE_MAX = 60
const NOTE_MAX = 500

const toast = useToastStore()

const title = ref('')
const happened = ref('')
const partnerId = ref('')
const eventId = ref('')
const note = ref('')
const submitting = ref(false)
const errors = reactive({ title: '', happened: '', partner: '', event: '' })

const partnerOptions = ref<{ value: string; label: string }[]>([])
const eventOptions = ref<{ value: string; label: string }[]>([])

function resetForm(): void {
  title.value = ''
  happened.value = dayjs().format('YYYY-MM-DDTHH:mm')
  partnerId.value = ''
  eventId.value = ''
  note.value = ''
  errors.title = ''
  errors.happened = ''
  errors.partner = ''
  errors.event = ''
}

// 對象：已連結的人；活動：我主辦的，或我以 going 參加的已結束活動（後端 createExchange 要求主辦或 going）
async function loadOptions(): Promise<void> {
  const [connections, hosted, attended] = await Promise.allSettled([
    listConnections(),
    listEvents({ scope: 'past', mine: 'hosting', page_size: 50 }),
    listEvents({ scope: 'past', mine: 'attending', page_size: 50 }),
  ])
  partnerOptions.value =
    connections.status === 'fulfilled'
      ? connections.value.map((c) => ({ value: String(c.user.id), label: c.user.nickname }))
      : []
  const events = new Map<number, string>()
  if (hosted.status === 'fulfilled') {
    for (const e of hosted.value.items) events.set(e.id, e.title)
  }
  if (attended.status === 'fulfilled') {
    for (const e of attended.value.items) {
      if (e.my_rsvp === 'going') events.set(e.id, e.title)
    }
  }
  eventOptions.value = [...events].map(([id, name]) => ({ value: String(id), label: name }))
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    resetForm()
    void loadOptions()
  },
)

function validate(): boolean {
  const trimmed = title.value.trim()
  errors.title = trimmed ? '' : '請輸入標題'
  if (!happened.value) {
    errors.happened = '請選擇發生時間'
  } else if (dayjs(happened.value).isAfter(dayjs())) {
    errors.happened = '發生時間不能晚於現在'
  } else {
    errors.happened = ''
  }
  return !errors.title && !errors.happened
}

async function onSubmit(): Promise<void> {
  if (submitting.value || !validate()) return
  // datetime-local 回傳 'YYYY-MM-DDTHH:mm'，後端需要秒數
  const happenedAt = happened.value.length === 16 ? `${happened.value}:00` : happened.value
  const payload: ExchangeCreateIn = {
    title: title.value.trim(),
    happened_at: happenedAt,
    note: note.value.trim(),
    partner_id: partnerId.value ? Number(partnerId.value) : null,
    event_id: eventId.value ? Number(eventId.value) : null,
  }
  submitting.value = true
  try {
    await createExchange(payload)
    emit('saved')
  } catch (e) {
    if (e instanceof ApiError && e.code === 'future_time') {
      errors.happened = e.detail
    } else if (e instanceof ApiError && (e.code === 'event_not_found' || e.code === 'not_participant')) {
      errors.event = e.detail
    } else if (e instanceof ApiError && e.code === 'not_connected') {
      errors.partner = e.detail
    } else {
      toast.push({ text: e instanceof ApiError ? e.detail : '儲存失敗，請稍後再試', kind: 'error' })
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Modal :open="open" title="新增交流紀錄" @close="emit('close')">
    <form class="exchange-form" novalidate @submit.prevent="onSubmit">
      <TextField
        v-model="title"
        label="標題"
        :maxlength="TITLE_MAX"
        required
        placeholder="例如：期中報告討論"
        :error="errors.title"
      />
      <TextField
        v-model="happened"
        label="發生時間"
        type="datetime-local"
        required
        :error="errors.happened"
      />
      <SelectField
        v-model="partnerId"
        label="交流對象（選填）"
        placeholder="不指定對象"
        :options="partnerOptions"
        :error="errors.partner"
        hint="只能選擇已建立連結的同學"
      />
      <SelectField
        v-model="eventId"
        label="相關活動（選填）"
        placeholder="不關聯活動"
        :options="eventOptions"
        :error="errors.event"
        hint="只列出你主辦、或已確定參加（going）的已結束活動"
      />
      <TextArea
        v-model="note"
        label="備註（選填）"
        :maxlength="NOTE_MAX"
        :rows="4"
      />
      <div class="exchange-form-actions">
        <PillButton type="submit" variant="solid" :loading="submitting">儲存</PillButton>
        <PillButton variant="ghost" @click="emit('close')">取消</PillButton>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
.exchange-form {
  display: grid;
  gap: 20px;
}

.exchange-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: flex-end;
}
</style>
