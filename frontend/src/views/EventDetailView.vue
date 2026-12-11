<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { PhArrowLeft } from '@phosphor-icons/vue'
import { getEvent } from '@/api/events'
import { ApiError } from '@/api/errors'
import EventPanel from '@/components/domain/EventPanel.vue'
import { parseEventId } from '@/components/events/eventModel'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

type Status = 'loading' | 'ready' | 'notfound' | 'forbidden'

const route = useRoute()
const eventId = ref<number | null>(null)
const status = ref<Status>('loading')

// 離開本頁的轉場期間 route 已指向別的頁面，這裡一律不更新狀態。
function inView(): boolean {
  return route.name === 'event-detail'
}

async function check(): Promise<void> {
  if (!inView()) return
  const id = parseEventId(route.params.id)
  eventId.value = id
  if (id === null) {
    status.value = 'notfound'
    return
  }
  status.value = 'loading'
  try {
    // 先確認權限與存在；EventPanel 會再載入一次資料（它是共用元件，不接受外部資料）
    await getEvent(id)
    if (inView()) status.value = 'ready'
  } catch (err) {
    if (!inView()) return
    if (err instanceof ApiError && (err.status === 404 || err.code === 'event_not_found')) {
      status.value = 'notfound'
    } else if (err instanceof ApiError && err.status === 403) {
      status.value = 'forbidden'
    } else {
      // 其他錯誤交給 EventPanel 自己顯示載入失敗
      status.value = 'ready'
    }
  }
}

watch(() => [route.name, route.params.id] as const, () => { void check() })
void check()
</script>

<template>
  <section class="container event-detail">
    <h1 class="visually-hidden">活動詳情</h1>

    <div class="event-detail__back">
      <PillButton variant="ghost" size="sm" to="/events">
        <PhArrowLeft :size="16" aria-hidden="true" />
        所有活動
      </PillButton>
    </div>

    <div v-if="status === 'loading'" class="event-detail__skeleton" aria-busy="true">
      <Skeleton shape="tile" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="status === 'notfound'" title="找不到這個活動" text="連結可能有誤，請回到活動列表重新選擇。" />
    <EmptyState v-else-if="status === 'forbidden'" title="沒有查看權限" text="這個活動只對社群成員開放。" />

    <EventPanel
      v-else-if="eventId !== null"
      :key="eventId"
      :event-id="eventId"
      class="event-detail__panel"
    />
  </section>
</template>

<style scoped>
.event-detail {
  padding-block: var(--sp-4) var(--section-y);
  display: grid;
  gap: var(--sp-4);
}

.event-detail__back {
  display: flex;
}

.event-detail__skeleton {
  display: grid;
  gap: var(--sp-4);
  max-width: 720px;
}

.event-detail__panel {
  max-width: 720px;
}
</style>
