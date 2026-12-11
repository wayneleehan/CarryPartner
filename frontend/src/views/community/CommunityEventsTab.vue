<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listEvents } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { EventDetail, EventSummary } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import EventList from '@/components/events/EventList.vue'
import EventPanel from '@/components/domain/EventPanel.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TextFilterBar from '@/components/ui/TextFilterBar.vue'

type Scope = 'upcoming' | 'past'

const { community } = useCommunityContext()

const communityId = computed(() => community.value?.id ?? null)
/** 成員（任何角色）可建立活動；非成員看不到這個分頁的建立按鈕 */
const canCreate = computed(() => Boolean(community.value?.my_role))

const scope = ref<Scope>('upcoming')
const scopeGroups = [
  {
    key: 'scope',
    label: '時間',
    options: [
      { value: 'upcoming', label: '即將到來' },
      { value: 'past', label: '過去' },
    ],
  },
]

function onScopeChange(next: Record<string, string | string[]>): void {
  scope.value = next.scope === 'past' ? 'past' : 'upcoming'
}

const events = ref<EventSummary[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorText = ref('')
const selectedId = ref<number | null>(null)

// 每次重新查詢都遞增；過期的回應直接丟棄
let requestSeq = 0

async function load(): Promise<void> {
  const id = communityId.value
  if (id === null) return
  const seq = ++requestSeq
  status.value = 'loading'
  try {
    const out = await listEvents({ community_id: id, scope: scope.value, page_size: 50 })
    if (seq !== requestSeq) return
    events.value = out.items
    status.value = 'ready'
  } catch (err) {
    if (seq !== requestSeq) return
    errorText.value = err instanceof ApiError ? err.detail : '活動載入失敗，請稍後再試'
    status.value = 'error'
  }
}

watch([communityId, scope], () => { void load() }, { immediate: true })

function onChanged(detail: EventDetail): void {
  events.value = events.value.map((e) => (e.id === detail.id ? detail : e))
}
</script>

<template>
  <section class="community-events">
    <div class="community-events__head">
      <TextFilterBar :groups="scopeGroups" :model-value="{ scope }" @update:model-value="onScopeChange" />
      <PillButton
        v-if="canCreate && communityId !== null"
        variant="solid"
        size="sm"
        :to="`/events/new?community_id=${communityId}`"
      >
        建立活動
      </PillButton>
    </div>

    <div v-if="status === 'loading' && events.length === 0" class="community-events__skeleton" aria-busy="true">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="status === 'error'" title="活動載入失敗" :text="errorText">
      <template #action>
        <PillButton variant="outline" @click="load">重試</PillButton>
      </template>
    </EmptyState>

    <EventList v-else-if="events.length > 0" :events="events" @open="(id) => (selectedId = id)" />

    <EmptyState
      v-else
      title="目前沒有社群活動"
      :text="canCreate ? '成員可以建立第一個活動。' : '社群成員建立的活動會顯示在這裡。'"
    />

    <SidePeek :open="selectedId !== null" title="活動詳情" @close="selectedId = null">
      <EventPanel v-if="selectedId !== null" :event-id="selectedId" @changed="onChanged" />
    </SidePeek>
  </section>
</template>

<style scoped>
.community-events {
  display: grid;
  gap: 24px;
  padding-top: 24px;
}

.community-events__head {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
}

.community-events__skeleton {
  display: grid;
  gap: 16px;
}
</style>
