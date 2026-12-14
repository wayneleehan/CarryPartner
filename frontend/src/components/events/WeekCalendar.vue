<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { PhCaretLeft, PhCaretRight } from '@phosphor-icons/vue'
import { getCalendar } from '@/api/calendar'
import type { CalendarItem, DateStr } from '@/api/types'
import { itemsByDay, timeLabel, todayStr, WEEKDAY_LABELS } from '@/components/calendar/calendarMath'

// 我的活動周曆：只放「活動」（不含個人行程），用顏色區分我主辦／別人主辦。
const emit = defineEmits<{ open: [id: number] }>()

/** 週一開始 */
function mondayOf(date: DateStr): DateStr {
  const d = dayjs(date)
  const offset = (d.day() + 6) % 7
  return d.subtract(offset, 'day').format('YYYY-MM-DD')
}

const today = todayStr()
const weekStart = ref<DateStr>(mondayOf(today))
const days = computed<DateStr[]>(() =>
  Array.from({ length: 7 }, (_, i) => dayjs(weekStart.value).add(i, 'day').format('YYYY-MM-DD')),
)
const rangeLabel = computed(() => {
  const s = dayjs(days.value[0])
  const e = dayjs(days.value[6])
  return `${s.format('M/D')} – ${e.format(s.month() === e.month() ? 'D' : 'M/D')}`
})
const isThisWeek = computed(() => weekStart.value === mondayOf(today))

const items = ref<CalendarItem[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
let seq = 0

async function load(): Promise<void> {
  const mine = ++seq
  status.value = 'loading'
  try {
    const out = (await getCalendar({ start: days.value[0], end: days.value[6] })) ?? []
    if (mine !== seq) return
    items.value = out.filter((it) => it.source === 'event')
    status.value = 'ready'
  } catch {
    if (mine !== seq) return
    items.value = []
    status.value = 'error'
  }
}

watch(weekStart, () => { void load() }, { immediate: true })

const byDay = computed(() => itemsByDay(items.value, [days.value]))
const total = computed(() => items.value.length)

function shift(delta: number): void {
  weekStart.value = dayjs(weekStart.value).add(delta * 7, 'day').format('YYYY-MM-DD')
}

defineExpose({ reload: load })
</script>

<template>
  <section class="week" aria-labelledby="week-title">
    <header class="week__head">
      <div class="week__title-wrap">
        <h2 id="week-title" class="week__title">我的活動</h2>
        <span class="week__range">{{ rangeLabel }}</span>
      </div>
      <div class="week__nav">
        <button v-if="!isThisWeek" type="button" class="week__today" @click="weekStart = mondayOf(today)">本週</button>
        <button type="button" class="week__arrow" aria-label="上一週" @click="shift(-1)">
          <PhCaretLeft :size="16" weight="bold" />
        </button>
        <button type="button" class="week__arrow" aria-label="下一週" @click="shift(1)">
          <PhCaretRight :size="16" weight="bold" />
        </button>
      </div>
    </header>

    <ul class="week__legend" aria-label="圖例">
      <li><span class="week__swatch is-host" aria-hidden="true" />我主辦</li>
      <li><span class="week__swatch is-guest" aria-hidden="true" />別人主辦</li>
    </ul>

    <ol class="week__grid" :class="{ 'is-stale': status === 'loading' }" :aria-busy="status === 'loading' ? 'true' : undefined">
      <li v-for="(d, i) in days" :key="d" class="week__day" :class="{ 'is-today': d === today }">
        <div class="week__date">
          <span class="week__wd">週{{ WEEKDAY_LABELS[i] }}</span>
          <span class="week__dnum">{{ dayjs(d).date() }}</span>
        </div>
        <ul v-if="byDay[d]?.length" class="week__items">
          <li v-for="it in byDay[d]" :key="it.id">
            <button
              type="button"
              class="week__ev"
              :class="it.is_host ? 'is-host' : 'is-guest'"
              @click="emit('open', it.id)"
            >
              <span class="week__ev-time">{{ timeLabel(it) }}</span>
              <span class="week__ev-title">{{ it.title }}</span>
              <span class="visually-hidden">{{ it.is_host ? '（我主辦）' : '（別人主辦）' }}</span>
            </button>
          </li>
        </ul>
        <span v-else class="week__none" aria-label="沒有活動" />
      </li>
    </ol>

    <p v-if="status === 'ready' && total === 0" class="week__empty">這週還沒有活動，到下面逛逛吧。</p>
    <p v-else-if="status === 'error'" class="week__empty">周曆載入失敗，請稍後再試。</p>
  </section>
</template>

<style scoped>
.week {
  --host-bg: var(--mint-1);
  --host-bar: var(--accent-ink);
  --guest-bg: #f6edcf;
  --guest-bar: #b08a3e;
  display: grid;
  gap: var(--sp-3);
  padding: var(--sp-5);
  background: var(--surface);
  border-radius: var(--r-xl);
  box-shadow: var(--shadow-1);
}

.week__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
}
.week__title-wrap {
  display: flex;
  align-items: baseline;
  gap: var(--sp-3);
  min-width: 0;
}
.week__title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.week__range {
  color: var(--muted);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.week__nav {
  display: flex;
  align-items: center;
  gap: 4px;
}
.week__arrow,
.week__today {
  display: inline-grid;
  place-items: center;
  height: 32px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--ink);
  cursor: pointer;
  transition: background var(--dur-fast) var(--ease-out);
}
.week__arrow {
  width: 32px;
  padding: 0;
}
.week__today {
  padding: 0 12px;
  font-size: 13px;
}
.week__arrow:hover,
.week__today:hover {
  background: var(--fill-strong);
}

.week__legend {
  display: flex;
  gap: var(--sp-4);
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 13px;
}
.week__legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.week__swatch {
  width: 12px;
  height: 12px;
  border-radius: 4px;
}
.week__swatch.is-host {
  background: var(--host-bg);
  box-shadow: inset 3px 0 0 var(--host-bar);
}
.week__swatch.is-guest {
  background: var(--guest-bg);
  box-shadow: inset 3px 0 0 var(--guest-bar);
}

/* 手機：一天一列（日期在左、活動在右） */
.week__grid {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
  transition: opacity var(--dur-fast) var(--ease-out);
}
.week__grid.is-stale {
  opacity: 0.5;
}
.week__day {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr);
  gap: var(--sp-3);
  align-items: start;
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.week__day:first-child {
  border-top: 0;
}
.week__date {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  line-height: 1;
}
.week__wd {
  color: var(--muted);
  font-size: 12px;
}
.week__dnum {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.week__day.is-today .week__dnum {
  background: var(--ink);
  color: var(--on-ink);
}
.week__items {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.week__none {
  align-self: center;
  height: 1px;
  margin-top: 13px;
  background: var(--line);
}
.week__ev {
  display: grid;
  gap: 2px;
  width: 100%;
  padding: 8px 10px 8px 13px;
  border: 0;
  border-radius: var(--r-sm);
  text-align: left;
  color: var(--ink);
  cursor: pointer;
  transition: filter var(--dur-fast) var(--ease-out);
}
.week__ev.is-host {
  background: var(--host-bg);
  box-shadow: inset 3px 0 0 var(--host-bar);
}
.week__ev.is-guest {
  background: var(--guest-bg);
  box-shadow: inset 3px 0 0 var(--guest-bar);
}
.week__ev:hover {
  filter: brightness(0.97);
}
.week__ev-time {
  color: var(--ink-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.week__ev-title {
  overflow: hidden;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.week__empty {
  margin: 0;
  color: var(--muted);
  font-size: 14px;
}

/* 桌機：七欄周曆 */
@media (min-width: 768px) {
  .week {
    padding: var(--sp-6);
  }
  .week__grid {
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 8px;
  }
  .week__day {
    grid-template-columns: 1fr;
    align-content: start;
    gap: var(--sp-2);
    min-height: 168px;
    padding: 10px 8px;
    border-top: 0;
    border-radius: var(--r-md);
    background: var(--bg, #f7f5f0);
  }
  .week__day.is-today {
    box-shadow: inset 0 0 0 1.5px var(--ink);
  }
  .week__date {
    flex-direction: row;
    justify-content: space-between;
    padding: 0 2px;
  }
  .week__none {
    display: none;
  }
  .week__ev {
    padding: 6px 8px 6px 11px;
  }
  .week__ev-title {
    font-size: 13px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .week__grid,
  .week__ev {
    transition: none;
  }
}
</style>
