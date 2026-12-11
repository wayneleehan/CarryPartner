<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { cancelEvent, createEvent, getEvent, updateEvent } from '@/api/events'
import { listCommunities } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunityRef, EventDetail } from '@/api/types'
import { useConflictConfirm } from '@/composables/useConflictConfirm'
import { useToastStore } from '@/stores/toast'
import EventEditorForm from '@/components/events/EventEditorForm.vue'
import {
  eventFormFromDetail,
  emptyEventForm,
  hasEventFormErrors,
  parseEventId,
  toEventCreateIn,
  toEventUpdateIn,
  validateEventForm,
  type EventFormErrors,
  type EventFormField,
  type EventFormState,
} from '@/components/events/eventModel'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

// 伺服器錯誤碼 → 對應欄位（spec §7.11）；其餘錯誤以 toast 顯示 detail
const FIELD_BY_CODE: Partial<Record<string, EventFormField>> = {
  invalid_time_range: 'endTime',
  location_required: 'location',
  invalid_deadline: 'rsvpDate',
  capacity_below_going: 'capacity',
}

type Status = 'loading' | 'ready' | 'error' | 'notfound' | 'forbidden'

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

// 模式由 route 同步（見 syncRoute）；離開本頁的轉場期間 route 已是別的頁面，因此只在本頁路由時更新。
const isEdit = ref(false)
const editId = ref<number | null>(null)

function inEditor(): boolean {
  return route.name === 'event-new' || route.name === 'event-edit'
}

function syncRoute(): void {
  isEdit.value = route.name === 'event-edit'
  editId.value = parseEventId(route.params.id)
}

const status = ref<Status>('loading')
const detail = ref<EventDetail | null>(null)
const communities = ref<CommunityRef[]>([])
const form = ref<EventFormState>(emptyEventForm())
const errors = ref<EventFormErrors>({})
const saving = ref(false)
const cancelOpen = ref(false)
const cancelling = ref(false)

const { check, dialogProps, confirm, cancel } = useConflictConfirm({
  confirmText: '仍要繼續',
  question: '仍要繼續嗎？',
  cancelText: '再想想',
})

/** 目前所屬社群若不在「我的社群」清單中（例如已退出），仍要能顯示在下拉選單裡 */
const communityOptions = computed<CommunityRef[]>(() => {
  const list = [...communities.value]
  const current = detail.value?.community
  if (current && !list.some((c) => c.id === current.id)) list.unshift(current)
  return list
})

const canCancel = computed(() => isEdit.value && detail.value?.status === 'active')
const cancelTo = computed<RouteLocationRaw>(() =>
  editId.value !== null ? { path: '/events', query: { event: String(editId.value) } } : '/events',
)

async function loadCommunities(): Promise<void> {
  try {
    const page = await listCommunities({ mine: true, page_size: 50 })
    communities.value = page.items.map((c) => ({ id: c.id, name: c.name }))
  } catch {
    toast.push({ text: '社群清單載入失敗，所屬社群暫時只能選公開活動', kind: 'error' })
  }
}

async function fetchDetail(): Promise<EventDetail | null> {
  if (!isEdit.value || editId.value === null) return null
  return getEvent(editId.value)
}

async function load(): Promise<void> {
  if (!inEditor()) return
  if (isEdit.value && editId.value === null) {
    status.value = 'notfound'
    return
  }
  status.value = 'loading'
  try {
    const [loaded] = await Promise.all([fetchDetail(), loadCommunities()])
    if (!inEditor()) return
    if (loaded) {
      if (!loaded.can_edit) {
        status.value = 'forbidden'
        return
      }
      detail.value = loaded
      form.value = eventFormFromDetail(loaded)
    } else {
      // 只接受「我的社群」清單中存在的 community_id；未知的預設值直接丟棄，改為公開活動
      const preset = parseEventId(route.query.community_id)
      const known = preset !== null && communities.value.some((c) => c.id === preset)
      form.value = emptyEventForm(known && preset !== null ? String(preset) : '')
    }
    errors.value = {}
    status.value = 'ready'
  } catch (err) {
    if (!inEditor()) return
    status.value = err instanceof ApiError && err.code === 'event_not_found' ? 'notfound' : 'error'
  }
}

watch(() => route.fullPath, () => {
  if (!inEditor()) return
  syncRoute()
  void load()
})
syncRoute()
void load()

function applyServerError(err: unknown): void {
  if (err instanceof ApiError) {
    const field = FIELD_BY_CODE[err.code]
    if (field) {
      errors.value = { ...errors.value, [field]: err.detail }
      return
    }
    toast.push({ text: err.detail, kind: 'error' })
    return
  }
  toast.push({ text: '儲存失敗，請稍後再試', kind: 'error' })
}

async function submit(): Promise<void> {
  if (saving.value) return
  errors.value = validateEventForm(form.value, { goingCount: detail.value?.going_count ?? null })
  if (hasEventFormErrors(errors.value)) return

  const createBody = toEventCreateIn(form.value)
  // 只提醒、不阻擋：有衝突時先確認（編輯時排除自己）
  const exclude = isEdit.value && editId.value !== null ? { exclude_event_id: editId.value } : {}
  const proceed = await check(createBody.start_at, createBody.end_at, exclude)
  if (!proceed) return

  saving.value = true
  try {
    const saved =
      isEdit.value && editId.value !== null
        ? await updateEvent(editId.value, toEventUpdateIn(form.value))
        : await createEvent(createBody)
    toast.push({ text: isEdit.value ? '活動已更新' : '活動已建立', kind: 'success' })
    await router.push({ path: '/events', query: { event: String(saved.id) } })
  } catch (err) {
    applyServerError(err)
  } finally {
    saving.value = false
  }
}

async function confirmCancelEvent(): Promise<void> {
  if (editId.value === null || cancelling.value) return
  cancelling.value = true
  try {
    await cancelEvent(editId.value)
    cancelOpen.value = false
    toast.push({ text: '活動已取消', kind: 'success' })
    await router.push({ path: '/events', query: { event: String(editId.value) } })
  } catch (err) {
    cancelOpen.value = false
    toast.push({ text: err instanceof ApiError ? err.detail : '取消活動失敗，請稍後再試', kind: 'error' })
  } finally {
    cancelling.value = false
  }
}
</script>

<template>
  <section class="container event-editor">
    <SectionHeading :level="1" :title="isEdit ? '編輯活動' : '建立活動'" />

    <div v-if="status === 'loading'" class="event-editor__skeleton" aria-busy="true">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="status === 'notfound'" title="找不到這個活動" text="連結可能有誤。" />
    <EmptyState v-else-if="status === 'forbidden'" title="沒有編輯權限" text="只有主辦人或社群管理員可以編輯這個活動。" />
    <EmptyState v-else-if="status === 'error'" title="活動載入失敗" text="請稍後再試。">
      <template #action>
        <PillButton variant="outline" @click="load">重試</PillButton>
      </template>
    </EmptyState>

    <template v-else>
      <EventEditorForm
        v-model="form"
        :errors="errors"
        :communities="communityOptions"
        :editing="isEdit"
        @submit="submit"
      >
        <template #actions>
          <div class="event-editor__actions">
            <PillButton type="submit" variant="solid" :loading="saving" :disabled="saving">
              {{ isEdit ? '儲存變更' : '建立活動' }}
            </PillButton>
            <PillButton variant="ghost" :to="cancelTo">返回</PillButton>
            <PillButton v-if="canCancel" variant="outline" @click="cancelOpen = true">取消活動</PillButton>
          </div>
        </template>
      </EventEditorForm>
    </template>

    <ConfirmDialog v-bind="dialogProps" @confirm="confirm" @cancel="cancel" />

    <ConfirmDialog
      :open="cancelOpen"
      title="取消這個活動？"
      message="取消後活動會標示為已取消，已報名的人仍可在活動頁看到。這個動作無法復原。"
      confirm-text="確認取消活動"
      cancel-text="再想想"
      danger
      @confirm="confirmCancelEvent"
      @cancel="cancelOpen = false"
    />
  </section>
</template>

<style scoped>
.event-editor {
  padding-block: var(--sp-4) var(--section-y);
  display: grid;
  gap: var(--sp-5);
}

.event-editor__skeleton {
  display: grid;
  gap: var(--sp-4);
  max-width: 720px;
}

.event-editor__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
  align-items: center;
  padding-top: var(--sp-2);
}
</style>
