<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import dayjs from 'dayjs'
import type { CalendarItem, DateStr } from '@/api/types'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { WEEKDAY_LABELS, itemVariant } from './calendarMath'

/** 最多顯示的項目條數，超過以「+N」代表 */
const MAX_BARS = 3

const props = defineProps<{
  /** 6×7 月矩陣（calendarMath.monthMatrix） */
  matrix: DateStr[][]
  /** 每日項目（calendarMath.itemsByDay） */
  itemsByDay: Record<DateStr, CalendarItem[]>
  /** 目前顯示的月份 'YYYY-MM'，不在此月的格子淡化 */
  month: string
  today: DateStr
  selected: DateStr
}>()

const emit = defineEmits<{
  /** 點格子、或鍵盤移動焦點時觸發；目標日期若不在目前月份，由頁面切換月份 */
  select: [date: DateStr]
  'open-item': [item: CalendarItem]
}>()

/** < 600px：項目條縮成不可互動的色點，點擊落在整格（日期）上 */
const isNarrow = useMediaQuery('(max-width: 599px)')

// roving tabindex：同一時間只有一格可以用 Tab 進入；方向鍵移動它
const activeDate = ref<DateStr>(props.selected)
watch(
  () => props.selected,
  (d) => {
    activeDate.value = d
  },
)

const rootEl = ref<HTMLElement | null>(null)

const weeks = computed(() =>
  props.matrix.map((row) =>
    row.map((date) => {
      const items = props.itemsByDay[date] ?? []
      return {
        date,
        day: Number(date.slice(8, 10)),
        outside: date.slice(0, 7) !== props.month,
        bars: items.slice(0, MAX_BARS).map((item) => ({
          item,
          key: `${item.source}-${item.id}`,
          variant: itemVariant(item),
        })),
        more: Math.max(0, items.length - MAX_BARS),
        count: items.length,
      }
    }),
  ),
)

const monthLabel = computed(() => {
  const d = dayjs(`${props.month}-01`)
  return `${d.year()} 年 ${d.month() + 1} 月`
})

/** 例：「12月10日 週四，2 個行程」 */
function cellLabel(date: DateStr, count: number): string {
  const d = dayjs(date)
  const base = `${d.month() + 1}月${d.date()}日 週${WEEKDAY_LABELS[(d.day() + 6) % 7]}`
  return count > 0 ? `${base}，${count} 個行程` : base
}

function moveTo(date: DateStr): void {
  activeDate.value = date
  emit('select', date)
  void nextTick(() => {
    rootEl.value?.querySelector<HTMLElement>(`[data-date="${date}"]`)?.focus()
  })
}

/** 方向鍵：←→ 一天、↑↓ 一週、Home／End 該週一／週日、PageUp／PageDown 上下月 */
function onKeydown(event: KeyboardEvent): void {
  const current = activeDate.value
  const d = dayjs(current)
  const offset = (d.day() + 6) % 7 // 週一 = 0
  let target: string | null = null
  switch (event.key) {
    case 'ArrowLeft':
      target = d.subtract(1, 'day').format('YYYY-MM-DD')
      break
    case 'ArrowRight':
      target = d.add(1, 'day').format('YYYY-MM-DD')
      break
    case 'ArrowUp':
      target = d.subtract(7, 'day').format('YYYY-MM-DD')
      break
    case 'ArrowDown':
      target = d.add(7, 'day').format('YYYY-MM-DD')
      break
    case 'Home':
      target = d.subtract(offset, 'day').format('YYYY-MM-DD')
      break
    case 'End':
      target = d.add(6 - offset, 'day').format('YYYY-MM-DD')
      break
    case 'PageUp':
      target = d.subtract(1, 'month').format('YYYY-MM-DD')
      break
    case 'PageDown':
      target = d.add(1, 'month').format('YYYY-MM-DD')
      break
    default:
      return
  }
  event.preventDefault()
  moveTo(target)
}
</script>

<template>
  <div ref="rootEl" class="month-grid" role="grid" :aria-label="`${monthLabel} 月曆`" @keydown="onKeydown">
    <div class="month-grid__row month-grid__head" role="row">
      <span
        v-for="w in WEEKDAY_LABELS"
        :key="w"
        class="month-grid__weekday"
        role="columnheader"
      >{{ w }}</span>
    </div>
    <div v-for="(week, wi) in weeks" :key="wi" class="month-grid__row" role="row">
      <div
        v-for="cell in week"
        :key="cell.date"
        class="cell"
        :class="{
          'is-outside': cell.outside,
          'is-today': cell.date === today,
          'is-selected': cell.date === selected,
        }"
        role="gridcell"
        :data-date="cell.date"
        :tabindex="cell.date === activeDate ? 0 : -1"
        :aria-label="cellLabel(cell.date, cell.count)"
        :aria-selected="cell.date === selected"
        :aria-current="cell.date === today ? 'date' : undefined"
        @click="emit('select', cell.date)"
      >
        <span class="cell__num" aria-hidden="true">{{ cell.day }}</span>
        <div v-if="cell.bars.length" class="cell__bars" :class="{ 'cell__bars--dots': isNarrow }">
          <template v-if="isNarrow">
            <span
              v-for="bar in cell.bars"
              :key="bar.key"
              class="dot"
              :class="`dot--${bar.variant}`"
              aria-hidden="true"
            />
          </template>
          <template v-else>
            <!-- 項目條是滑鼠捷徑；鍵盤使用者由格子與當天清單（AgendaList）進入 -->
            <button
              v-for="bar in cell.bars"
              :key="bar.key"
              type="button"
              tabindex="-1"
              class="bar"
              :class="`bar--${bar.variant}`"
              :title="bar.item.title"
              @click.stop="emit('open-item', bar.item)"
            >
              <span class="bar__text">{{ bar.item.title }}</span>
            </button>
            <button
              v-if="cell.more > 0"
              type="button"
              tabindex="-1"
              class="cell__more"
              @click.stop="emit('select', cell.date)"
            >
              +{{ cell.more }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.month-grid {
  width: 100%;
  border-top: 1px solid var(--line-strong);
  border-left: 1px solid var(--line);
}

.month-grid__row {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}

.month-grid__weekday {
  padding: 8px 6px;
  font-size: var(--fs-small);
  color: var(--muted);
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  text-align: left;
}

.cell {
  display: grid;
  align-content: start;
  gap: 6px;
  min-width: 0;
  min-height: 96px;
  padding: 6px;
  border-bottom: 1px solid var(--line);
  border-right: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  cursor: pointer;
}

.cell:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}

.cell.is-outside {
  background: transparent;
  color: var(--muted);
}

.cell.is-selected {
  outline: 1px solid var(--ink);
  outline-offset: -1px;
}

.cell__num {
  justify-self: start;
  min-width: 26px;
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  line-height: 26px;
  text-align: center;
}

.cell.is-today .cell__num {
  background: var(--accent);
  color: var(--ink);
}

.cell__bars {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.bar {
  display: block;
  width: 100%;
  min-width: 0;
  padding: 2px 4px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 12px;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
}

.bar__text {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* 活動＝霧藍底 */
.bar--event {
  background: var(--accent-soft);
}

/* 自訂讀書＝深藍外框 */
.bar--study {
  border-color: var(--ink);
  color: var(--ink);
}

/* 已安排的交流＝黑外框 */
.bar--exchange {
  border-color: var(--ink);
}

/* 其他＝淡外框 */
.bar--other {
  border-color: var(--line);
  color: var(--muted);
}

.bar:focus-visible,
.cell__more:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}

.cell__more {
  justify-self: start;
  padding: 2px 4px;
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

@media (hover: hover) {
  .bar:hover {
    border-color: var(--ink);
  }
}

.dot {
  display: block;
  width: 7px;
  height: 7px;
  border: 0;
}

.cell__bars--dots {
  grid-auto-flow: column;
  justify-content: start;
  gap: 3px;
}

.dot--event {
  background: var(--accent);
}

.dot--study {
  background: var(--ink);
}

.dot--exchange {
  background: var(--ink);
}

.dot--other {
  background: var(--line);
}

/* 手機寬度：格子較窄，減少內距與最小高度 */
@media (max-width: 599px) {
  .month-grid__weekday {
    padding: 6px 2px;
    text-align: center;
  }

  .cell {
    min-height: 56px;
    padding: 4px 2px;
  }
}
</style>
