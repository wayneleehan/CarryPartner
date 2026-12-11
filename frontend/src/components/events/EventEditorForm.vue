<script setup lang="ts">
import { computed } from 'vue'
import type { CommunityRef, EventType } from '@/api/types'
import { EVENT_TYPE_LABELS } from '@/constants'
import ImageUploader from '@/components/domain/ImageUploader.vue'
import TagPicker from '@/components/domain/TagPicker.vue'
import SelectField from '@/components/ui/SelectField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'
import {
  EVENT_TAG_CATEGORIES,
  EVENT_TAG_MAX,
  EVENT_TITLE_MAX,
  EVENT_URL_MAX,
  type EventFormErrors,
  type EventFormState,
} from './eventModel'

const props = defineProps<{
  modelValue: EventFormState
  errors: EventFormErrors
  communities: CommunityRef[]
  /** 編輯模式：所屬社群鎖定（PATCH 不含 community_id） */
  editing?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: EventFormState]
  submit: []
}>()

const communityOptions = computed(() => [
  { value: '', label: '不屬於社群（公開活動）' },
  ...props.communities.map((c) => ({ value: String(c.id), label: c.name })),
])

const eventTypeOptions = Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

function set<K extends keyof EventFormState>(key: K, value: EventFormState[K]): void {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}

function setEventType(value: string): void {
  set('eventType', value as EventType)
}
</script>

<template>
  <form class="event-form" novalidate @submit.prevent="emit('submit')">
    <SelectField
      id="event-community"
      label="所屬社群"
      :model-value="modelValue.communityId"
      :options="communityOptions"
      :disabled="editing"
      :hint="editing ? '建立後不可更改所屬社群' : '不選則為公開活動，任何人都能看到'"
      @update:model-value="set('communityId', $event)"
    />

    <TextField
      id="event-title"
      label="活動名稱"
      required
      :maxlength="EVENT_TITLE_MAX"
      :model-value="modelValue.title"
      :error="errors.title"
      @update:model-value="set('title', $event)"
    />

    <SelectField
      id="event-type"
      label="活動類型"
      required
      :model-value="modelValue.eventType"
      :options="eventTypeOptions"
      @update:model-value="setEventType"
    />

    <TextArea
      id="event-description"
      label="活動說明"
      :rows="5"
      :model-value="modelValue.description"
      @update:model-value="set('description', $event)"
    />

    <div class="event-form__pair">
      <TextField
        id="event-start-date"
        label="開始日期"
        type="date"
        required
        :model-value="modelValue.startDate"
        :error="errors.startDate"
        @update:model-value="set('startDate', $event)"
      />
      <TextField
        id="event-start-time"
        label="開始時間"
        type="time"
        required
        :model-value="modelValue.startTime"
        :error="errors.startTime"
        @update:model-value="set('startTime', $event)"
      />
    </div>

    <div class="event-form__pair">
      <TextField
        id="event-end-date"
        label="結束日期"
        type="date"
        required
        :model-value="modelValue.endDate"
        :error="errors.endDate"
        @update:model-value="set('endDate', $event)"
      />
      <TextField
        id="event-end-time"
        label="結束時間"
        type="time"
        required
        :model-value="modelValue.endTime"
        :error="errors.endTime"
        @update:model-value="set('endTime', $event)"
      />
    </div>

    <TextField
      id="event-location"
      label="地點"
      :model-value="modelValue.location"
      :error="errors.location"
      hint="實體地點或線上連結至少填一個"
      @update:model-value="set('location', $event)"
    />

    <TextField
      id="event-online-url"
      label="線上連結"
      type="url"
      placeholder="https://"
      :maxlength="EVENT_URL_MAX"
      :model-value="modelValue.onlineUrl"
      :error="errors.onlineUrl"
      @update:model-value="set('onlineUrl', $event)"
    />

    <TextField
      id="event-capacity"
      label="人數上限"
      type="number"
      :model-value="modelValue.capacity"
      :error="errors.capacity"
      hint="留空表示不限人數"
      @update:model-value="set('capacity', $event)"
    />

    <div class="event-form__pair">
      <TextField
        id="event-rsvp-date"
        label="報名截止日期（選填）"
        type="date"
        :model-value="modelValue.rsvpDate"
        :error="errors.rsvpDate"
        @update:model-value="set('rsvpDate', $event)"
      />
      <TextField
        id="event-rsvp-time"
        label="報名截止時間"
        type="time"
        :model-value="modelValue.rsvpTime"
        :error="errors.rsvpTime"
        @update:model-value="set('rsvpTime', $event)"
      />
    </div>

    <ImageUploader
      :model-value="modelValue.coverUrl"
      shape="square"
      label="活動封面（選填）"
      @update:model-value="set('coverUrl', $event)"
    />

    <TagPicker
      :model-value="modelValue.tags"
      :allowed-categories="EVENT_TAG_CATEGORIES"
      :max="EVENT_TAG_MAX"
      @update:model-value="set('tags', $event)"
    />

    <slot name="actions" />
  </form>
</template>

<style scoped>
/* .card 規格：surface、r-lg、1px line、padding 16 */
.event-form {
  display: grid;
  gap: var(--sp-5);
  max-width: 720px;
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.event-form__pair {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--sp-4);
}

@media (max-width: 479px) {
  .event-form__pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
