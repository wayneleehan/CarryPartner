<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listEvents } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { EventDetail, EventQuery, EventSummary, EventType } from '@/api/types'
import { EVENT_TYPE_LABELS } from '@/constants'
import CommunityEventSwitch from '@/components/communities/CommunityEventSwitch.vue'
import EventList from '@/components/events/EventList.vue'
import { parseEventId } from '@/components/events/eventModel'
import EventPanel from '@/components/domain/EventPanel.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TextFilterBar from '@/components/ui/TextFilterBar.vue'
import { useToastStore } from '@/stores/toast'

const PAGE_SIZE = 20

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

type FilterValue = string | string[]
const filters = ref<Record<string, FilterValue>>({ scope: 'upcoming', mine: '', type: '' })

const filterGroups = [
  {
    key: 'scope',
    label: '時間',
    options: [
      { value: 'upcoming', label: '即將到來' },
      { value: 'past', label: '過去' },
    ],
  },
  {
    key: 'mine',
    label: '我的',
    options: [
      { value: 'attending', label: '我參加的' },
      { value: 'hosting', label: '我主辦的' },
    ],
  },
  {
    key: 'type',
    label: '類型',
    options: Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => ({ value, label })),
  },
]

function filterText(key: string): string {
  const value = filters.value[key]
  return typeof value === 'string' ? value : ''
}

/** 單選群組再點一次會變成空字串；時間範圍不允許空白，回到「即將到來」。 */
function onFilterChange(next: Record<string, FilterValue>): void {
  filters.value = { ...next, scope: typeof next.scope === 'string' && next.scope ? next.scope : 'upcoming' }
}

function buildQuery(page: number): EventQuery {
  const query: EventQuery = {
    scope: filterText('scope') === 'past' ? 'past' : 'upcoming',
    page,
    page_size: PAGE_SIZE,
  }
  const mine = filterText('mine')
  if (mine === 'hosting' || mine === 'attending') query.mine = mine
  const type = filterText('type')
  if (type) query.event_type = type as EventType
  return query
}

const items = ref<EventSummary[]>([])
const total = ref(0)
const page = ref(1)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorText = ref('')
const loadingMore = ref(false)
const hasMore = computed(() => items.value.length < total.value)

// 每次重新查詢都遞增；較早送出的回應若已過期就丟棄
let requestSeq = 0

async function reload(): Promise<void> {
  const seq = ++requestSeq
  status.value = 'loading'
  try {
    const out = await listEvents(buildQuery(1))
    if (seq !== requestSeq) return
    items.value = out.items
    total.value = out.total
    page.value = 1
    status.value = 'ready'
  } catch (err) {
    if (seq !== requestSeq) return
    errorText.value = err instanceof ApiError ? err.detail : '活動載入失敗，請稍後再試'
    status.value = 'error'
  }
}

async function loadMore(): Promise<void> {
  if (loadingMore.value || !hasMore.value) return
  const seq = requestSeq
  loadingMore.value = true
  try {
    const out = await listEvents(buildQuery(page.value + 1))
    if (seq !== requestSeq) return
    items.value = [...items.value, ...out.items]
    page.value += 1
  } catch (err) {
    if (seq === requestSeq) {
      toast.push({ text: err instanceof ApiError ? err.detail : '載入更多活動失敗，請稍後再試', kind: 'error' })
    }
  } finally {
    loadingMore.value = false
  }
}

watch(filters, () => { void reload() }, { deep: true })
void reload()

// 側滑面板的開關存在 URL（?event=<id>），可分享、重新整理後仍保持開啟。
// 這個視圖離開時（App.vue 的 out-in 轉場）route 已是別的頁面，因此只在本頁路由時同步。
const selectedId = ref<number | null>(null)

function syncSelected(): void {
  if (route.name !== 'events') return
  selectedId.value = parseEventId(route.query.event)
}

watch(() => [route.name, route.query.event] as const, syncSelected, { immediate: true })

function openEvent(id: number): void {
  void router.replace({ query: { ...route.query, event: String(id) } })
}

function closeEvent(): void {
  const query = { ...route.query }
  delete query.event
  void router.replace({ query })
}

function onChanged(detail: EventDetail): void {
  items.value = items.value.map((e) => (e.id === detail.id ? detail : e))
}
</script>

<template>
  <section class="container events-page">
    <CommunityEventSwitch active="events" />

    <SectionHeading :level="1" title="活動">
      <template #actions>
        <PillButton variant="solid" size="md" to="/events/new">建立活動</PillButton>
      </template>
    </SectionHeading>

    <TextFilterBar
      class="events-page__filters"
      :groups="filterGroups"
      :model-value="filters"
      @update:model-value="onFilterChange"
    />

    <div v-if="status === 'loading' && items.length === 0" class="events-page__skeleton" aria-busy="true">
      <Skeleton v-for="n in 4" :key="n" shape="line" />
    </div>

    <EmptyState v-else-if="status === 'error'" title="活動載入失敗" :text="errorText">
      <template #action>
        <PillButton variant="outline" @click="reload">重試</PillButton>
      </template>
    </EmptyState>

    <div
      v-else-if="items.length > 0"
      class="events-page__results"
      :class="{ 'is-stale': status === 'loading' }"
      :aria-busy="status === 'loading' ? 'true' : undefined"
    >
      <EventList :events="items" @open="openEvent" />
      <div v-if="hasMore" class="events-page__more">
        <PillButton variant="outline" :loading="loadingMore" @click="loadMore">載入更多</PillButton>
      </div>
    </div>

    <EmptyState
      v-else
      title="目前沒有符合條件的活動"
      text="換個篩選條件，或建立一個新活動。"
    />

    <SidePeek :open="selectedId !== null" title="活動詳情" @close="closeEvent">
      <EventPanel v-if="selectedId !== null" :event-id="selectedId" @changed="onChanged" />
    </SidePeek>
  </section>
</template>

<style scoped>
.events-page {
  padding-block: var(--sp-4) var(--section-y);
  display: grid;
  justify-items: stretch;
  gap: var(--sp-5);
}

.events-page > :deep(.ces) {
  justify-self: start;
}

.events-page__skeleton {
  display: grid;
  gap: var(--sp-6);
  padding: var(--sp-6) var(--sp-4);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.events-page__results {
  display: grid;
  gap: var(--sp-5);
  transition: opacity var(--dur-fast) var(--ease-out);
}

/* 重新篩選時保留舊列表但變淡、不可點，避免點到過期的資料 */
.events-page__results.is-stale {
  opacity: 0.4;
  pointer-events: none;
}

.events-page__more {
  display: flex;
  justify-content: center;
  padding-top: var(--sp-2);
}

@media (prefers-reduced-motion: reduce) {
  .events-page__results {
    transition: none;
  }
}
</style>
