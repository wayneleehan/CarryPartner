<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { PhLink, PhMapPin, PhWarning } from '@phosphor-icons/vue'
import { cancelEvent, getEvent } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { CalendarItem, EventDetail, RsvpStatus } from '@/api/types'
import { EVENT_TYPE_LABELS, RSVP_LABELS, TAG_CATEGORY_LABELS } from '@/constants'
import { useRsvpWithConflictCheck } from '@/composables/useRsvpWithConflictCheck'
import { useToastStore } from '@/stores/toast'
import { assetUrl } from '@/utils/asset'
import { formatTimeRange } from '@/utils/format'
import { isSafeUrl } from '@/utils/url'
import Avatar from '@/components/ui/Avatar.vue'
import AvatarStack from '@/components/ui/AvatarStack.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import CoverPlaceholder from '@/components/ui/CoverPlaceholder.vue'
import DateBlock from '@/components/ui/DateBlock.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TagChip from '@/components/ui/TagChip.vue'
import ConflictList from './ConflictList.vue'

const props = defineProps<{ eventId: number }>()
const emit = defineEmits<{ changed: [event: EventDetail] }>()

// 報名按鈕順序（spec §5.10）
const RSVP_ORDER: RsvpStatus[] = ['going', 'maybe', 'not_going']

const event = ref<EventDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const busyStatus = ref<RsvpStatus | null>(null)
const lastConflicts = ref<CalendarItem[]>([])
const cancelOpen = ref(false)
const cancelling = ref(false)

const {
  rsvp,
  dialogProps,
  confirmConflict,
  cancelConflict,
} = useRsvpWithConflictCheck()

const isCancelled = computed(() => event.value?.status === 'cancelled')
const coverUrl = computed(() => assetUrl(event.value?.cover_url ?? null))

/** 報名按鈕是否可按：已取消／已截止全部停用；額滿時只有「參加」停用（自己已是參加者則例外） */
function canPick(status: RsvpStatus): boolean {
  const e = event.value
  if (!e || busyStatus.value !== null) return false
  if (e.status === 'cancelled' || !e.rsvp_open) return false
  if (status === 'going' && e.is_full && e.my_rsvp !== 'going') return false
  return true
}

let loadSeq = 0
async function load(id: number): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  loadError.value = ''
  try {
    const detail = await getEvent(id)
    if (seq !== loadSeq) return
    event.value = detail
    lastConflicts.value = []
  } catch (err) {
    if (seq !== loadSeq) return
    loadError.value =
      err instanceof ApiError && err.code === 'event_not_found'
        ? '找不到這個活動，或你沒有查看權限'
        : '活動載入失敗，請稍後再試'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(() => props.eventId, (id) => load(id), { immediate: true })

async function onRsvp(status: RsvpStatus): Promise<void> {
  const e = event.value
  if (!e || busyStatus.value !== null) return
  busyStatus.value = status
  const id = props.eventId
  try {
    const out = await rsvp(e, status)
    // eventId 在等待期間已改變：丟棄舊活動的回應，避免覆蓋新活動的畫面
    if (out && props.eventId === id) {
      event.value = out.event
      lastConflicts.value = out.conflicts
      emit('changed', out.event)
    }
  } finally {
    busyStatus.value = null
  }
}

async function doCancelEvent(): Promise<void> {
  const e = event.value
  if (!e || cancelling.value) return
  cancelling.value = true
  try {
    const detail = await cancelEvent(e.id)
    if (props.eventId === e.id) {
      event.value = detail
      emit('changed', detail)
    }
    cancelOpen.value = false
    useToastStore().push({ text: '活動已取消', kind: 'success' })
  } catch (err) {
    useToastStore().push({
      text: err instanceof ApiError ? err.detail : '取消活動失敗，請稍後再試',
      kind: 'error',
    })
  } finally {
    cancelling.value = false
  }
}
</script>

<template>
  <section class="event-panel" :aria-busy="loading">
    <Skeleton v-if="loading && !event" shape="tile" />
    <p v-else-if="loadError" class="ep-error" role="alert">{{ loadError }}</p>

    <template v-else-if="event">
      <div class="ep-cover">
        <img v-if="coverUrl" :src="coverUrl" alt="" class="ep-cover-img" width="640" height="360" loading="lazy" decoding="async" />
        <CoverPlaceholder v-else :text="event.title" :seed="event.title" />
      </div>

      <p class="ep-type">{{ EVENT_TYPE_LABELS[event.event_type] }}</p>
      <h2 class="ep-title" :class="{ 'is-cancelled': isCancelled }">{{ event.title }}</h2>
      <p v-if="isCancelled" class="ep-flag">活動已取消</p>

      <div class="ep-when">
        <DateBlock :date="event.start_at" />
        <div class="ep-when-text">
          <p>{{ formatTimeRange(event.start_at, event.end_at) }}</p>
          <p v-if="event.location" class="ep-muted ep-line">
            <PhMapPin :size="14" aria-hidden="true" />{{ event.location }}
          </p>
          <p v-if="isSafeUrl(event.online_url)" class="ep-line">
            <PhLink :size="14" aria-hidden="true" />
            <a :href="event.online_url" target="_blank" rel="noopener noreferrer" class="ep-link">線上連結</a>
          </p>
        </div>
      </div>

      <div class="ep-host">
        <Avatar :src="event.host.avatar_url" :name="event.host.nickname" :size="32" />
        <span>主辦人 {{ event.host.nickname }}</span>
        <RouterLink v-if="event.community" :to="`/communities/${event.community.id}`" class="ep-community">
          {{ event.community.name }}
        </RouterLink>
      </div>

      <div v-if="event.tags.length" class="ep-tags">
        <TagChip
          v-for="tag in event.tags"
          :key="tag.id"
          :label="tag.name"
          :category="TAG_CATEGORY_LABELS[tag.category]"
          kind="have"
          size="sm"
        />
      </div>

      <p v-if="event.description" class="ep-desc">{{ event.description }}</p>

      <section v-if="!isCancelled" class="ep-rsvp" aria-label="報名" :class="{ 'is-full': event.is_full }">
        <p v-if="event.is_full" class="ep-full">已額滿</p>
        <p v-else-if="!event.rsvp_open" class="ep-closed">報名已截止</p>
        <p v-else-if="event.remaining !== null" class="ep-remaining">剩餘 {{ event.remaining }} 位</p>

        <div class="ep-rsvp-actions">
          <PillButton
            v-for="status in RSVP_ORDER"
            :key="status"
            class="ep-rsvp-btn"
            :variant="event.my_rsvp === status ? 'solid' : 'outline'"
            :aria-pressed="event.my_rsvp === status ? 'true' : 'false'"
            :disabled="!canPick(status)"
            :loading="busyStatus === status"
            @click="onRsvp(status)"
          >
            {{ RSVP_LABELS[status] }}
          </PillButton>
        </div>

        <div v-if="lastConflicts.length" class="ep-warn" role="status">
          <p class="ep-warn-title"><PhWarning :size="16" weight="fill" aria-hidden="true" />這個活動與你的其他行程時間重疊：</p>
          <ConflictList :items="lastConflicts" />
        </div>
      </section>

      <div class="ep-attendees">
        <AvatarStack :users="event.attendees_going" :total="event.going_count" :max="5" :size="32" />
        <span class="ep-muted">{{ event.going_count }} 人參加</span>
      </div>

      <div v-if="event.can_edit" class="ep-owner">
        <PillButton size="sm" :to="`/events/${event.id}/edit`">編輯</PillButton>
        <PillButton v-if="!isCancelled" size="sm" variant="danger" @click="cancelOpen = true">
          取消活動
        </PillButton>
      </div>
    </template>

    <ConfirmDialog v-bind="dialogProps" @confirm="confirmConflict" @cancel="cancelConflict" />

    <ConfirmDialog
      :open="cancelOpen"
      title="取消活動"
      message="取消後活動會顯示為已取消，報名紀錄會保留。確定要取消嗎？"
      confirm-text="確認取消"
      cancel-text="保留活動"
      danger
      @confirm="doCancelEvent"
      @cancel="cancelOpen = false"
    />
  </section>
</template>

<style scoped>
.event-panel {
  display: grid;
  gap: var(--sp-4);
  color: var(--ink);
}

/* 封面：16:9、高度 ≤ 200px、r-lg */
.ep-cover {
  aspect-ratio: 16 / 9;
  max-height: 200px;
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--mint-1);
}

.ep-cover-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.ep-type,
.ep-muted {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.ep-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--fs-h2);
  line-height: var(--lh-heading);
  font-weight: var(--fw-medium);
  letter-spacing: var(--ls-heading);
  overflow-wrap: anywhere;
}

.ep-title.is-cancelled {
  text-decoration: line-through;
  color: var(--muted);
}

.ep-flag {
  margin: 0;
  justify-self: start;
  padding: 2px var(--sp-3);
  border-radius: var(--r-pill);
  background: var(--fill-strong);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.ep-when {
  display: flex;
  gap: var(--sp-3);
  align-items: flex-start;
}

.ep-when-text p {
  margin: 0 0 2px;
}

.ep-line {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ep-link,
.ep-community {
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.ep-host,
.ep-attendees {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
}

.ep-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ep-desc {
  margin: 0;
  white-space: pre-wrap;
  line-height: var(--lh-body);
}

/* 報名卡片：.card 規格（surface、r-lg、1px line） */
.ep-rsvp {
  display: grid;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.ep-rsvp.is-full {
  background: var(--fill);
}

.ep-full,
.ep-closed,
.ep-remaining {
  margin: 0;
  font-size: var(--fs-small);
}

.ep-full,
.ep-closed {
  font-weight: var(--fw-semibold);
  color: var(--ink-2);
}

/* RSVP 三鍵 pill 並排、等寬 */
.ep-rsvp-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--sp-2);
}

.ep-rsvp-btn {
  width: 100%;
  padding-inline: var(--sp-2);
}

.ep-owner {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.ep-warn {
  display: grid;
  gap: 6px;
  padding: var(--sp-3);
  border-radius: var(--r-md);
  background: var(--warn-bg);
  font-size: var(--fs-small);
}

.ep-warn p {
  margin: 0;
}

.ep-warn-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: var(--fw-medium);
}

.ep-error {
  margin: 0;
  color: var(--danger);
}
</style>
