<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  createCalendarEntry,
  deleteCalendarEntry,
  updateCalendarEntry,
} from '@/api/calendar'
import { ApiError } from '@/api/errors'
import { listConnections } from '@/api/invitations'
import type { CalendarEntryIn, CalendarItem, CalendarEntryKind, DateStr } from '@/api/types'
import { ENTRY_KIND_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SelectField from '@/components/ui/SelectField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'

const props = defineProps<{
  open: boolean
  /** null＝新增；有值＝編輯該自訂行程（id 為 calendar_entries.id） */
  entry: CalendarItem | null
  /** 新增時預設的開始日期 */
  defaultDate: DateStr
}>()

const emit = defineEmits<{
  close: []
  /** 儲存成功；conflicts 由頁面顯示提示條（只提醒、不阻擋） */
  saved: [conflicts: CalendarItem[]]
  deleted: []
}>()

const toast = useToastStore()

const KIND_OPTIONS = (Object.keys(ENTRY_KIND_LABELS) as CalendarEntryKind[]).map((k) => ({
  value: k,
  label: ENTRY_KIND_LABELS[k],
}))

interface FormState {
  title: string
  kind: CalendarEntryKind
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  location: string
  partnerId: string
  note: string
}

interface FormErrors {
  title?: string
  startDate?: string
  startTime?: string
  endDate?: string
  endTime?: string
  partnerId?: string
}

const DEFAULT_START_TIME = '19:00'
const DEFAULT_END_TIME = '21:00'

const form = reactive<FormState>(emptyForm(props.defaultDate))
const errors = reactive<FormErrors>({})
const saving = ref(false)
const deleting = ref(false)
const confirmingDelete = ref(false)
const partnerOptions = ref<{ value: string; label: string }[]>([])

const isEdit = computed(() => props.entry !== null)
const showPartner = computed(() => form.kind === 'exchange')

function emptyForm(date: DateStr): FormState {
  return {
    title: '',
    kind: 'study',
    startDate: date,
    startTime: DEFAULT_START_TIME,
    endDate: date,
    endTime: DEFAULT_END_TIME,
    location: '',
    partnerId: '',
    note: '',
  }
}

function fillFromEntry(entry: CalendarItem): FormState {
  return {
    title: entry.title,
    kind: entry.kind ?? 'other',
    startDate: entry.start_at.slice(0, 10),
    startTime: entry.start_at.slice(11, 16),
    endDate: entry.end_at.slice(0, 10),
    endTime: entry.end_at.slice(11, 16),
    location: entry.location,
    partnerId: entry.partner ? String(entry.partner.id) : '',
    note: entry.note,
  }
}

function clearErrors(): void {
  for (const key of Object.keys(errors) as (keyof FormErrors)[]) delete errors[key]
}

async function loadPartners(): Promise<void> {
  try {
    const connections = await listConnections()
    const options = connections.map((c) => ({ value: String(c.user.id), label: c.user.nickname }))
    // 編輯時，原對象若已不在連結中，仍保留選項，避免欄位被清空
    const current = props.entry?.partner
    if (current && !options.some((o) => o.value === String(current.id))) {
      options.unshift({ value: String(current.id), label: current.nickname })
    }
    partnerOptions.value = options
  } catch (e) {
    partnerOptions.value = []
    toast.push({ text: errorText(e), kind: 'error' })
  }
}

// 每次開啟時重新填表；從 props 讀取，不在內部保留舊狀態
watch(
  () => props.open,
  (open) => {
    if (!open) return
    Object.assign(form, props.entry ? fillFromEntry(props.entry) : emptyForm(props.defaultDate))
    clearErrors()
    confirmingDelete.value = false
    void loadPartners()
  },
  { immediate: true },
)

// 切換成「已安排的交流」時才需要對象；切走時清掉，避免送出舊值
watch(
  () => form.kind,
  (kind) => {
    if (kind !== 'exchange') form.partnerId = ''
  },
)

function validate(): boolean {
  clearErrors()
  if (!form.title.trim()) errors.title = '請輸入行程標題'
  if (!form.startDate) errors.startDate = '請選擇開始日期'
  if (!form.startTime) errors.startTime = '請選擇開始時間'
  if (!form.endDate) errors.endDate = '請選擇結束日期'
  if (!form.endTime) errors.endTime = '請選擇結束時間'
  if (!errors.startDate && !errors.startTime && !errors.endDate && !errors.endTime) {
    const start = `${form.startDate}T${form.startTime}:00`
    const end = `${form.endDate}T${form.endTime}:00`
    if (end <= start) errors.endTime = '結束時間需晚於開始時間'
  }
  return Object.keys(errors).length === 0
}

function buildBody(): CalendarEntryIn {
  return {
    title: form.title.trim(),
    kind: form.kind,
    start_at: `${form.startDate}T${form.startTime}:00`,
    end_at: `${form.endDate}T${form.endTime}:00`,
    location: form.location.trim(),
    note: form.note.trim(),
    partner_id: showPartner.value && form.partnerId ? Number(form.partnerId) : null,
  }
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.detail
  return '發生錯誤，請稍後再試'
}

async function save(): Promise<void> {
  if (saving.value || !validate()) return
  saving.value = true
  const body = buildBody()
  try {
    const res = props.entry
      ? await updateCalendarEntry(props.entry.id, body)
      : await createCalendarEntry(body)
    toast.push({ text: props.entry ? '已更新行程' : '已新增行程', kind: 'success' })
    emit('saved', res.conflicts)
    emit('close')
  } catch (e) {
    // 欄位層級的錯誤顯示在欄位下；其餘以 toast 呈現
    if (e instanceof ApiError && e.code === 'invalid_time_range') {
      errors.endTime = e.detail || '結束時間需晚於開始時間'
    } else if (e instanceof ApiError && e.code === 'not_connected') {
      errors.partnerId = e.detail || '只能選擇已連結的對象'
    } else {
      toast.push({ text: errorText(e), kind: 'error' })
    }
  } finally {
    saving.value = false
  }
}

async function remove(): Promise<void> {
  if (!props.entry || deleting.value) return
  deleting.value = true
  try {
    await deleteCalendarEntry(props.entry.id)
    toast.push({ text: '已刪除行程', kind: 'success' })
    emit('deleted')
    emit('close')
  } catch (e) {
    toast.push({ text: errorText(e), kind: 'error' })
  } finally {
    deleting.value = false
    confirmingDelete.value = false
  }
}

/** 欄位中按 Enter 送出；備註（textarea）保留換行 */
function onEnter(event: KeyboardEvent): void {
  if (event.target instanceof HTMLTextAreaElement) return
  event.preventDefault()
  void save()
}

function onClose(): void {
  if (saving.value || deleting.value) return
  emit('close')
}
</script>

<template>
  <Modal :open="open" :title="isEdit ? '編輯行程' : '新增行程'" @close="onClose">
    <form class="entry-form" novalidate @submit.prevent="save" @keydown.enter="onEnter">
      <TextField
        id="entry-title"
        v-model="form.title"
        label="標題"
        required
        :maxlength="100"
        placeholder="例如：初會第三章習題"
        :error="errors.title"
        autocomplete="off"
      />

      <div class="entry-form__row">
        <SelectField
          id="entry-kind"
          v-model="form.kind"
          label="類型"
          :options="KIND_OPTIONS"
          required
        />
        <TextField
          id="entry-location"
          v-model="form.location"
          label="地點"
          :maxlength="200"
          placeholder="選填"
          autocomplete="off"
        />
      </div>

      <SelectField
        v-if="showPartner"
        id="entry-partner"
        v-model="form.partnerId"
        label="交流對象"
        :options="[{ value: '', label: '不指定' }, ...partnerOptions]"
        hint="只能選擇已連結的對象；不選也可以儲存"
        :error="errors.partnerId"
      />

      <div class="entry-form__row">
        <TextField
          id="entry-start-date"
          v-model="form.startDate"
          label="開始日期"
          type="date"
          required
          :error="errors.startDate"
        />
        <TextField
          id="entry-start-time"
          v-model="form.startTime"
          label="開始時間"
          type="time"
          required
          :error="errors.startTime"
        />
      </div>

      <div class="entry-form__row">
        <TextField
          id="entry-end-date"
          v-model="form.endDate"
          label="結束日期"
          type="date"
          required
          :error="errors.endDate"
        />
        <TextField
          id="entry-end-time"
          v-model="form.endTime"
          label="結束時間"
          type="time"
          required
          :error="errors.endTime"
        />
      </div>

      <TextArea
        id="entry-note"
        v-model="form.note"
        label="備註"
        :rows="3"
        :maxlength="500"
        placeholder="選填"
      />
    </form>

    <template #footer>
      <div class="entry-foot">
        <div class="entry-foot__left">
          <template v-if="isEdit">
            <template v-if="confirmingDelete">
              <span class="entry-foot__ask">確定刪除這筆行程？</span>
              <PillButton variant="solid" size="sm" :loading="deleting" @click="remove">刪除</PillButton>
              <PillButton variant="ghost" size="sm" :disabled="deleting" @click="confirmingDelete = false">
                保留
              </PillButton>
            </template>
            <PillButton v-else variant="ghost" size="sm" class="entry-foot__delete" @click="confirmingDelete = true">
              刪除行程
            </PillButton>
          </template>
        </div>
        <div class="entry-foot__right">
          <PillButton variant="outline" :disabled="saving" @click="onClose">取消</PillButton>
          <PillButton variant="solid" type="button" :loading="saving" @click="save">儲存</PillButton>
        </div>
      </div>
    </template>
  </Modal>
</template>

<style scoped>
.entry-form {
  display: grid;
  gap: 16px;
}

.entry-form__row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.entry-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}

.entry-foot__left,
.entry-foot__right {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.entry-foot__ask {
  font-size: var(--fs-small);
  color: var(--danger);
}

.entry-foot__delete {
  color: var(--danger);
}

@media (max-width: 599px) {
  .entry-form__row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
