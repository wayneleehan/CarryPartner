<script setup lang="ts">
import type { CalendarItem, DateStr } from '@/api/types'
import DateBlock from '@/components/ui/DateBlock.vue'
import { ENTRY_KIND_LABELS } from '@/constants'
import { dateLabel, itemVariant, timeLabel } from './calendarMath'

defineProps<{
  /** 依日期分組、由早到晚（calendarMath.groupByStartDate） */
  groups: { date: DateStr; items: CalendarItem[] }[]
  today: DateStr
}>()

const emit = defineEmits<{ 'open-item': [item: CalendarItem] }>()

function kindLabel(item: CalendarItem): string {
  if (item.source === 'event') return item.community?.name ?? '活動'
  return item.kind ? ENTRY_KIND_LABELS[item.kind] : ''
}
</script>

<template>
  <div class="agenda">
    <section v-for="group in groups" :key="group.date" class="agenda__group">
      <header class="agenda__head">
        <DateBlock :date="group.date" size="sm" />
        <div class="agenda__date">
          <span class="agenda__label">{{ dateLabel(group.date) }}</span>
          <span v-if="group.date === today" class="agenda__today">今天</span>
        </div>
      </header>
      <ul class="agenda__list">
        <li v-for="item in group.items" :key="`${item.source}-${item.id}`">
          <button
            type="button"
            class="agenda__item"
            :class="`agenda__item--${itemVariant(item)}`"
            @click="emit('open-item', item)"
          >
            <span class="agenda__time">{{ timeLabel(item) }}</span>
            <span class="agenda__title">{{ item.title }}</span>
            <span class="agenda__meta">
              <span v-if="kindLabel(item)">{{ kindLabel(item) }}</span>
              <span v-if="item.location">{{ item.location }}</span>
              <span v-else-if="item.online_url">線上</span>
            </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.agenda {
  display: grid;
  gap: 0;
  width: 100%;
}

.agenda__group {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 16px;
  padding: 16px 0;
  border-top: 1px solid var(--line);
}

.agenda__group:first-child {
  border-top: 1px solid var(--line-strong);
}

.agenda__head {
  display: grid;
  gap: 6px;
  align-content: start;
}

.agenda__date {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: baseline;
  font-size: var(--fs-small);
  color: var(--muted);
}

.agenda__label {
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.agenda__today {
  color: var(--ink);
}

.agenda__list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.agenda__item {
  display: grid;
  gap: 2px;
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid transparent;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

/* 活動＝霧藍底 */
.agenda__item--event {
  background: var(--accent-soft);
}

/* 自訂讀書＝深藍外框 */
.agenda__item--study {
  border-color: var(--ink);
}

/* 已安排的交流＝黑外框 */
.agenda__item--exchange {
  border-color: var(--ink);
}

.agenda__item--other {
  border-color: var(--line);
}

@media (hover: hover) {
  .agenda__item:hover .agenda__title {
    color: var(--ink);
  }
}

.agenda__item:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}

.agenda__time,
.agenda__meta {
  font-size: var(--fs-small);
  color: var(--muted);
}

.agenda__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
}

.agenda__title {
  font-weight: var(--fw-semibold);
  font-size: var(--fs-body);
  line-height: 1.4;
  overflow-wrap: anywhere;
}

@media (max-width: 599px) {
  .agenda__group {
    grid-template-columns: 48px minmax(0, 1fr);
    gap: 12px;
  }
}
</style>
