<script setup lang="ts">
import { computed } from 'vue'
import EventRow from '@/components/domain/EventRow.vue'
import type { EventSummary } from '@/api/types'
import { groupEventsByDay } from './eventModel'

const props = defineProps<{ events: EventSummary[] }>()
const emit = defineEmits<{ open: [id: number] }>()

const groups = computed(() => groupEventsByDay(props.events))
</script>

<template>
  <div class="event-list">
    <section v-for="group in groups" :key="group.key" class="event-list__group">
      <h2 class="event-list__day">{{ group.label }}</h2>
      <div class="event-list__rows">
        <EventRow
          v-for="event in group.events"
          :key="event.id"
          :event="event"
          @open="emit('open', event.id)"
        />
      </div>
    </section>
  </div>
</template>

<style scoped>
.event-list {
  display: grid;
  gap: var(--sp-6);
}

.event-list__group {
  display: grid;
  gap: var(--sp-2);
}

.event-list__day {
  margin: 0;
  padding-inline: var(--sp-1);
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

/* §3.3 grouped list：surface 底＋r-lg，列間 1px line（首尾不畫） */
.event-list__rows {
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--surface);
}

.event-list__rows > :deep(* + *) {
  border-top: 1px solid var(--line);
}
</style>
