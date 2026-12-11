<script setup lang="ts">
import { computed } from 'vue'
import { PhCaretRight } from '@phosphor-icons/vue'
import DateBlock from '@/components/ui/DateBlock.vue'
import AvatarStack from '@/components/ui/AvatarStack.vue'
import type { EventSummary } from '@/api/types'
import { weekdayZh } from '@/utils/format'

// §3.3 grouped list 的活動列：左 DateBlock、中標題＋meta、右 AvatarStack＋chevron。
// 外層（EventList）負責 surface、圓角與列間分隔線。
const props = defineProps<{ event: EventSummary }>()
const emit = defineEmits<{ open: [] }>()

// DateTimeStr 為台北時間字串，直接切片取時分，避免時區位移
const whenLabel = computed(
  () => `週${weekdayZh(props.event.start_at)} ${props.event.start_at.slice(11, 16)}`,
)
const groupLabel = computed(() => props.event.community?.name ?? '獨立活動')
const whereLabel = computed(() => props.event.location || (props.event.online_url ? '線上' : ''))
const cancelled = computed(() => props.event.status === 'cancelled')
</script>

<template>
  <button
    type="button"
    class="event-row"
    :class="{ 'is-cancelled': cancelled }"
    @click="emit('open')"
  >
    <DateBlock :date="event.start_at" class="er-date" />

    <span class="er-body">
      <span class="er-title">{{ event.title }}</span>
      <span class="er-when">{{ whenLabel }}<template v-if="whereLabel">・{{ whereLabel }}</template></span>
      <span class="er-meta">{{ event.host.nickname }}・{{ groupLabel }}</span>
    </span>

    <span class="er-side">
      <span v-if="cancelled" class="er-flag">已取消</span>
      <span v-else-if="event.is_full" class="er-flag">已額滿</span>
      <AvatarStack
        class="er-stack"
        :users="event.going_preview"
        :total="event.going_count"
        :max="3"
        :size="24"
      />
      <PhCaretRight :size="16" class="er-chevron" aria-hidden="true" />
    </span>
  </button>
</template>

<style scoped>
.event-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--sp-4);
  align-items: center;
  width: 100%;
  min-height: 72px;
  padding: var(--sp-4);
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-touch-callout: none;
  transition: background-color var(--dur-fast) var(--ease-out);
}

.event-row:active {
  background: var(--fill);
}

.er-body {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.er-title {
  overflow: hidden;
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.er-when,
.er-meta {
  overflow: hidden;
  font-size: var(--fs-small);
  color: var(--muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.event-row.is-cancelled .er-title {
  text-decoration: line-through;
  color: var(--muted);
}

.er-side {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  color: var(--muted);
}

.er-flag {
  padding: 2px var(--sp-2);
  border-radius: var(--r-pill);
  background: var(--fill);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  color: var(--ink-2);
  white-space: nowrap;
}

@media (max-width: 479px) {
  .er-stack {
    display: none;
  }
}

@media (hover: hover) and (pointer: fine) {
  .event-row:hover {
    background: var(--fill);
  }
}
</style>
