<script setup lang="ts">
import { computed } from 'vue'
import type { CollabMode, TimeSlot } from '@/api/types'
import { COLLAB_MODE_LABELS, TIME_SLOT_LABELS } from '@/constants'
import ChipGroup from '@/components/ui/ChipGroup.vue'

// spec §5.4：交流方式與可配合時段都是多選，值域固定。
const COLLAB_ORDER: CollabMode[] = ['one_on_one', 'group', 'online', 'offline']
const TIME_ORDER: TimeSlot[] = ['weekday_day', 'weekday_night', 'weekend_day', 'weekend_night', 'flexible']

const props = defineProps<{
  collabModes: CollabMode[]
  timeSlots: TimeSlot[]
}>()

const emit = defineEmits<{
  'update:collabModes': [value: CollabMode[]]
  'update:timeSlots': [value: TimeSlot[]]
}>()

const collabOptions = COLLAB_ORDER.map((value) => ({ value, label: COLLAB_MODE_LABELS[value] }))
const timeOptions = TIME_ORDER.map((value) => ({ value, label: TIME_SLOT_LABELS[value] }))

const collabValue = computed<string[]>({
  get: () => props.collabModes,
  set: (next) => emit('update:collabModes', next as CollabMode[]),
})

const timeValue = computed<string[]>({
  get: () => props.timeSlots,
  set: (next) => emit('update:timeSlots', next as TimeSlot[]),
})
</script>

<template>
  <div class="prefs">
    <fieldset class="prefs__group">
      <legend class="prefs__legend">交流方式</legend>
      <p class="prefs__hint">可多選，之後媒合時會用來比對。</p>
      <ChipGroup v-model="collabValue" :options="collabOptions" multiple />
    </fieldset>

    <fieldset class="prefs__group">
      <legend class="prefs__legend">可配合時段</legend>
      <p class="prefs__hint">選你通常有空的時間。</p>
      <ChipGroup v-model="timeValue" :options="timeOptions" multiple />
    </fieldset>
  </div>
</template>

<style scoped>
.prefs {
  display: grid;
  gap: var(--sp-6);
  min-width: 0;
}

.prefs__group {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.prefs__legend {
  margin-bottom: 4px;
  padding: 0;
  font-size: var(--fs-btn);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.prefs__hint {
  margin: 0 0 12px;
  font-size: var(--fs-small);
  color: var(--muted);
}
</style>
