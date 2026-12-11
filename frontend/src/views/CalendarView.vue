<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { PhCaretLeft, PhCaretRight, PhPlus, PhX } from '@phosphor-icons/vue'
import dayjs from 'dayjs'
import { getCalendar } from '@/api/calendar'
import { ApiError } from '@/api/errors'
import type { CalendarItem, DateStr } from '@/api/types'
import AgendaList from '@/components/calendar/AgendaList.vue'
import EntryEditorModal from '@/components/calendar/EntryEditorModal.vue'
import MonthGrid from '@/components/calendar/MonthGrid.vue'
import {
  dateLabel,
  groupByStartDate,
  itemsByDay,
  itemsOverlappingDays,
  matrixRange,
  monthMatrix,
  monthTitle,
  shiftMonth,
  todayStr,
} from '@/components/calendar/calendarMath'
import ConflictList from '@/components/domain/ConflictList.vue'
import EventPanel from '@/components/domain/EventPanel.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import IconButton from '@/components/ui/IconButton.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Tabs from '@/components/ui/Tabs.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useToastStore } from '@/stores/toast'

type ViewKey = 'month' | 'agenda'

const toast = useToastStore()

// <1024px 只有議程列表（月曆格子在手機太擠）；≥1024px 預設月曆並可切換（redesign v2 T6）
const isNarrow = useMediaQuery('(max-width: 1023px)')
const viewChoice = ref<ViewKey | null>(null)
const view = computed<ViewKey>(() => (isNarrow.value ? 'agenda' : (viewChoice.value ?? 'month')))
const VIEW_TABS = [
  { key: 'month', label: '月曆' },
  { key: 'agenda', label: '議程' },
]

// 目前顯示的月份（'YYYY-MM'）與選中的日期（DateStr）；皆為台北日期字串
// today 會在回到前景與每分鐘時更新，避免跨午夜後「今天」標示停在舊日期
const today = ref<DateStr>(todayStr())
const cursor = ref(today.value.slice(0, 7))
const selected = ref<DateStr>(today.value)

function refreshToday(): void {
  const t = todayStr()
  if (t !== today.value) today.value = t
}

const TODAY_TICK_MS = 60_000
let todayTimer: ReturnType<typeof setInterval> | undefined

function onVisibility(): void {
  if (document.visibilityState === 'visible') refreshToday()
}

onMounted(() => {
  void load()
  todayTimer = setInterval(refreshToday, TODAY_TICK_MS)
  document.addEventListener('visibilitychange', onVisibility)
})

onUnmounted(() => {
  if (todayTimer !== undefined) clearInterval(todayTimer)
  document.removeEventListener('visibilitychange', onVisibility)
})
const cursorYear = computed(() => Number(cursor.value.slice(0, 4)))
const cursorMonth = computed(() => Number(cursor.value.slice(5, 7)))
const matrix = computed(() => monthMatrix(cursorYear.value, cursorMonth.value))
const range = computed(() => matrixRange(matrix.value))
const monthEnd = computed(() => dayjs(`${cursor.value}-01`).endOf('month').format('YYYY-MM-DD'))

// 資料
const items = ref<CalendarItem[]>([])
const loaded = ref(false)
const loading = ref(false)
const loadError = ref('')
let loadSeq = 0

function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.detail
  return '發生錯誤，請稍後再試'
}

async function load(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  loadError.value = ''
  try {
    const res = await getCalendar({ start: range.value.start, end: range.value.end })
    if (seq !== loadSeq) return
    items.value = res
    loaded.value = true
  } catch (e) {
    if (seq !== loadSeq) return
    // 失敗時清空舊資料，改顯示行內錯誤與重試（不只跳 toast）
    items.value = []
    loadError.value = errorText(e)
    toast.push({ text: loadError.value, kind: 'error' })
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(range, () => {
  void load()
})

// 派生資料
const byDay = computed(() => itemsByDay(items.value, matrix.value))
const dayItems = computed(() => byDay.value[selected.value] ?? [])
const monthGroups = computed(() =>
  groupByStartDate(itemsOverlappingDays(items.value, `${cursor.value}-01`, monthEnd.value)),
)

// 月份導覽
function goMonth(ym: string): void {
  cursor.value = ym
  selected.value = `${ym}-01`
}

function prevMonth(): void {
  goMonth(shiftMonth(cursor.value, -1))
}

function nextMonth(): void {
  goMonth(shiftMonth(cursor.value, 1))
}

function goToday(): void {
  const t = todayStr()
  today.value = t
  cursor.value = t.slice(0, 7)
  selected.value = t
}

/** 格子被點或鍵盤移動到的日期；若落在其他月份，一併切換月份 */
function onSelect(date: DateStr): void {
  const ym = date.slice(0, 7)
  if (ym !== cursor.value) cursor.value = ym
  selected.value = date
}

function setView(key: string): void {
  viewChoice.value = key === 'agenda' ? 'agenda' : 'month'
}

// 活動 → side-peek；自訂項目 → 編輯 Modal
const peekEventId = ref<number | null>(null)
const editorOpen = ref(false)
const editorEntry = ref<CalendarItem | null>(null)

function openItem(item: CalendarItem): void {
  if (item.source === 'event') {
    peekEventId.value = item.id
    return
  }
  editorEntry.value = item
  editorOpen.value = true
}

function openCreate(): void {
  editorEntry.value = null
  editorOpen.value = true
}

// 儲存後的衝突提示（只提醒、不阻擋；儲存已完成）
const conflicts = ref<CalendarItem[]>([])

function onSaved(list: CalendarItem[]): void {
  conflicts.value = list
  void load()
}

function onDeleted(): void {
  void load()
}

function dismissConflicts(): void {
  conflicts.value = []
}
</script>

<template>
  <section class="container cal">
    <header class="cal__head">
      <RouterLink to="/me" class="cal__back">
        <PhCaretLeft :size="20" weight="bold" aria-hidden="true" />
        <span>我的</span>
      </RouterLink>
      <div class="cal__title-row">
        <h1 class="cal__title h2">{{ monthTitle(cursor) }}</h1>
        <div class="cal__nav" role="group" aria-label="切換月份">
          <IconButton :icon="PhCaretLeft" label="上個月" @click="prevMonth" />
          <PillButton variant="outline" size="sm" @click="goToday">今天</PillButton>
          <IconButton :icon="PhCaretRight" label="下個月" @click="nextMonth" />
        </div>
      </div>
      <div class="cal__toolbar">
        <Tabs
          v-if="!isNarrow"
          class="cal__views"
          variant="segmented"
          :tabs="VIEW_TABS"
          :model-value="view"
          aria-label="檢視方式"
          @update:model-value="setView"
        />
        <PillButton variant="solid" size="sm" @click="openCreate">
          <PhPlus :size="16" weight="bold" aria-hidden="true" />
          新增行程
        </PillButton>
      </div>
    </header>

    <div
      v-if="conflicts.length > 0"
      class="cal__banner"
      role="status"
      aria-live="polite"
    >
      <div class="cal__banner-body">
        <p class="cal__banner-text">已儲存。這筆行程與以下已安排的時段重疊，請留意時間安排：</p>
        <ConflictList :items="conflicts" />
      </div>
      <button type="button" class="cal__banner-close" aria-label="關閉提示" @click="dismissConflicts">
        <PhX :size="18" aria-hidden="true" />
      </button>
    </div>

    <!-- 首次載入：骨架 -->
    <div v-if="!loaded && loading" class="cal__skeleton" aria-busy="true">
      <Skeleton v-for="n in 5" :key="n" shape="line" />
    </div>

    <!-- 載入失敗（首次或換月後）：行內錯誤與重試 -->
    <div v-else-if="loadError" class="cal__error">
      <EmptyState title="行事曆載入失敗" :text="loadError" />
      <PillButton variant="outline" size="sm" :loading="loading" @click="load">重試</PillButton>
    </div>

    <template v-else>
      <div class="cal__body" :class="{ 'is-loading': loading }" :aria-busy="loading">
        <template v-if="view === 'month'">
          <div>
            <MonthGrid
              :matrix="matrix"
              :items-by-day="byDay"
              :month="cursor"
              :today="today"
              :selected="selected"
              @select="onSelect"
              @open-item="openItem"
            />
          </div>

          <div class="cal__day">
            <h2 class="cal__day-title h3">{{ dateLabel(selected) }}</h2>
            <p class="cal__day-count" aria-live="polite">共 {{ dayItems.length }} 個行程</p>
            <AgendaList
              v-if="dayItems.length > 0"
              :groups="[{ date: selected, items: dayItems }]"
              :today="today"
              @open-item="openItem"
            />
            <p v-else class="cal__day-empty">這天沒有行程。</p>
          </div>
        </template>

        <template v-else>
          <AgendaList
            v-if="monthGroups.length > 0"
            :groups="monthGroups"
            :today="today"
            @open-item="openItem"
          />
          <EmptyState
            v-else
            title="這個月還沒有行程"
            text="新增自己的讀書時段或安排交流，或到活動頁報名參加活動。"
          />
        </template>
      </div>
    </template>

    <SidePeek :open="peekEventId !== null" title="活動詳情" @close="peekEventId = null">
      <EventPanel
        v-if="peekEventId !== null"
        :event-id="peekEventId"
        @changed="load()"
      />
    </SidePeek>

    <EntryEditorModal
      :open="editorOpen"
      :entry="editorEntry"
      :default-date="selected"
      @close="editorOpen = false"
      @saved="onSaved"
      @deleted="onDeleted"
    />
  </section>
</template>

<style scoped>
.cal {
  display: grid;
  gap: var(--sp-4);
  align-content: start;
  padding-top: var(--sp-4);
  padding-bottom: var(--section-y);
}

.cal__head {
  display: grid;
  gap: var(--sp-3);
}

.cal__back {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  justify-self: start;
  min-height: 44px;
  margin-left: calc(var(--sp-2) * -1);
  padding: 0 var(--sp-3) 0 var(--sp-2);
  border-radius: var(--r-pill);
  color: var(--ink-2);
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  text-decoration: none;
}

@media (hover: hover) and (pointer: fine) {
  .cal__back:hover {
    background: var(--fill);
    color: var(--ink);
  }
}

.cal__title-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3) var(--sp-5);
  align-items: center;
  justify-content: space-between;
}

.cal__title {
  margin: 0;
  font-size: var(--fs-h1);
}

.cal__nav,
.cal__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  align-items: center;
}

.cal__toolbar {
  justify-content: space-between;
}

.cal__views {
  width: auto;
}

.cal__banner {
  display: flex;
  gap: var(--sp-3);
  align-items: flex-start;
  justify-content: space-between;
  padding: var(--sp-4);
  background: var(--warn-bg);
  border-radius: var(--r-lg);
  color: var(--ink);
}

.cal__banner-body {
  display: grid;
  gap: var(--sp-2);
  min-width: 0;
}

.cal__banner-text {
  margin: 0;
  font-size: var(--fs-small);
}

.cal__banner-close {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  margin: -10px -10px 0 0;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--ink);
  cursor: pointer;
}

.cal__skeleton {
  display: grid;
  gap: var(--sp-3);
  padding: var(--sp-4) 0;
}

.cal__error {
  display: grid;
  justify-items: start;
  gap: var(--sp-3);
}

.cal__body {
  display: grid;
  gap: var(--sp-5);
  transition: opacity var(--dur-fast) var(--ease-out);
}

.cal__body.is-loading {
  opacity: 0.6;
}

.cal__day {
  display: grid;
  gap: var(--sp-3);
}

.cal__day-title {
  margin: 0;
  padding-top: var(--sp-2);
  border-top: 1px solid var(--line-strong);
}

.cal__day-count {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.cal__day-empty {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

@media (max-width: 1023px) {
  .cal__toolbar {
    justify-content: flex-end;
  }
}
</style>
