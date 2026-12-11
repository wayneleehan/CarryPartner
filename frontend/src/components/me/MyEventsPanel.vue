<script setup lang="ts">
import { ref, watch } from 'vue'
import { listEvents } from '@/api/events'
import type { EventSummary } from '@/api/types'
import EventPanel from '@/components/domain/EventPanel.vue'
import EventRow from '@/components/domain/EventRow.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import TextFilterBar from '@/components/ui/TextFilterBar.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

type Role = 'hosting' | 'attending'
type Scope = 'upcoming' | 'past'

const DEFAULT_ROLE: Role = 'attending'
const DEFAULT_SCOPE: Scope = 'upcoming'

const FILTER_GROUPS = [
  {
    key: 'role',
    label: '身分',
    options: [
      { value: 'attending', label: '我參加' },
      { value: 'hosting', label: '我主辦' },
    ],
  },
  {
    key: 'scope',
    label: '時間',
    options: [
      { value: 'upcoming', label: '即將到來' },
      { value: 'past', label: '過去' },
    ],
  },
]

// 篩選值：單選；再點一次已選項會變成空字串，這裡改回預設值
const filters = ref<{ role: Role; scope: Scope }>({ role: DEFAULT_ROLE, scope: DEFAULT_SCOPE })

const { data, loading, error, load } = useLoader<EventSummary[]>(
  () =>
    listEvents({
      scope: filters.value.scope,
      mine: filters.value.role,
      page_size: 50,
    }).then((page) => page.items),
  [],
)

watch(
  () => [filters.value.role, filters.value.scope] as const,
  () => void load(),
)

function onFilter(value: Record<string, string | string[]>): void {
  const role = value.role === 'hosting' || value.role === 'attending' ? value.role : DEFAULT_ROLE
  const scope = value.scope === 'upcoming' || value.scope === 'past' ? value.scope : DEFAULT_SCOPE
  filters.value = { role, scope }
}

const openEventId = ref<number | null>(null)
</script>

<template>
  <div class="my-events">
    <TextFilterBar
      :groups="FILTER_GROUPS"
      :model-value="{ role: filters.role, scope: filters.scope }"
      @update:model-value="onFilter"
    />

    <div class="my-events-list">
      <PanelStatus
        :loading="loading"
        :error="error"
        :empty="data.length === 0"
        empty-title="這裡還沒有活動"
        empty-text="報名或主辦的活動會顯示在這裡。"
        skeleton="line"
        @retry="load"
      >
        <ul class="event-list">
          <li v-for="event in data" :key="event.id">
            <EventRow :event="event" @open="openEventId = event.id" />
          </li>
        </ul>
      </PanelStatus>
    </div>

    <SidePeek :open="openEventId !== null" title="活動詳情" @close="openEventId = null">
      <EventPanel
        v-if="openEventId !== null"
        :key="openEventId"
        :event-id="openEventId"
        @changed="load"
      />
    </SidePeek>
  </div>
</template>

<style scoped>
.my-events-list {
  margin-top: 24px;
}

.event-list {
  border-top: 1px solid var(--line-strong);
}
</style>
