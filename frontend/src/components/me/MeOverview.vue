<script setup lang="ts">
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { acceptCommunityInvite, declineCommunityInvite, listCommunities, listMyCommunityInvites } from '@/api/communities'
import { listEvents } from '@/api/events'
import { ApiError } from '@/api/errors'
import type { CommunitySummary, EventSummary, JoinRequest, Profile } from '@/api/types'
import EventPanel from '@/components/domain/EventPanel.vue'
import EventRow from '@/components/domain/EventRow.vue'
import CommunityTile from '@/components/domain/CommunityTile.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SidePeek from '@/components/ui/SidePeek.vue'
import TagChip from '@/components/ui/TagChip.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import { useCountersStore } from '@/stores/counters'
import { useToastStore } from '@/stores/toast'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

defineProps<{ profile: Profile | null }>()

const counters = useCountersStore()
const toast = useToastStore()

// 即將參加＝我主辦＋我參加（going／maybe）的活動，合併去重後依開始時間取前 3 筆
const upcoming = useLoader<EventSummary[]>(async () => {
  const [hosted, attended] = await Promise.all([
    listEvents({ scope: 'upcoming', mine: 'hosting', page_size: 3 }),
    listEvents({ scope: 'upcoming', mine: 'attending', page_size: 3 }),
  ])
  const byId = new Map<number, EventSummary>()
  for (const event of [...hosted.items, ...attended.items]) byId.set(event.id, event)
  return [...byId.values()]
    .sort((a, b) => a.start_at.localeCompare(b.start_at))
    .slice(0, 3)
}, [])
const myCommunities = useLoader<CommunitySummary[]>(
  () => listCommunities({ mine: true, page_size: 3 }).then((p) => p.items),
  [],
)
const invites = useLoader<JoinRequest[]>(() => listMyCommunityInvites(), [])

const busyInviteId = ref<number | null>(null)
const openEventId = ref<number | null>(null)

async function respondInvite(req: JoinRequest, accept: boolean): Promise<void> {
  if (busyInviteId.value !== null) return
  busyInviteId.value = req.id
  try {
    if (accept) {
      await acceptCommunityInvite(req.id)
      toast.push({ text: `已加入「${req.community.name}」`, kind: 'success' })
      void myCommunities.load()
    } else {
      await declineCommunityInvite(req.id)
      toast.push({ text: '已拒絕社群邀請', kind: 'info' })
    }
    invites.data.value = invites.data.value.filter((r) => r.id !== req.id)
    void counters.refresh()
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '操作失敗，請稍後再試', kind: 'error' })
  } finally {
    busyInviteId.value = null
  }
}
</script>

<template>
  <div class="overview">
    <section class="ov-pending">
        <h2 class="h3 ov-pending-title">待處理</h2>
        <RouterLink to="/connections?tab=received" class="ov-count">
          <span class="ov-count-num">{{ counters.counters.pending_invitations }}</span>
          <span class="ov-count-label">則待回覆的交流邀請 →</span>
        </RouterLink>

        <PanelStatus
          :loading="invites.loading.value"
          :error="invites.error.value"
          :empty="invites.data.value.length === 0"
          empty-title="沒有待處理的社群邀請"
          empty-text="被邀請加入社群時，會顯示在這裡。"
          @retry="invites.load"
        >
          <ul class="ov-invites">
            <li v-for="req in invites.data.value" :key="req.id" class="ov-invite">
              <div class="ov-invite-text">
                <p class="ov-invite-title">{{ req.community.name }}</p>
                <p class="ov-invite-meta">{{ req.message || '邀請你加入這個社群' }}</p>
              </div>
              <div class="ov-invite-actions">
                <PillButton
                  size="sm"
                  variant="solid"
                  :loading="busyInviteId === req.id"
                  @click="respondInvite(req, true)"
                >
                  接受
                </PillButton>
                <PillButton
                  size="sm"
                  variant="ghost"
                  :disabled="busyInviteId === req.id"
                  @click="respondInvite(req, false)"
                >
                  拒絕
                </PillButton>
              </div>
            </li>
          </ul>
        </PanelStatus>
    </section>

    <section class="ov-block">
      <header class="ov-head">
        <h2 class="h3">即將參加的活動</h2>
        <RouterLink to="/me?tab=events" class="ov-more">全部活動 →</RouterLink>
      </header>
      <PanelStatus
        :loading="upcoming.loading.value"
        :error="upcoming.error.value"
        :empty="upcoming.data.value.length === 0"
        empty-title="還沒有即將參加的活動"
        empty-text="到活動頁找一場想參加的吧。"
        @retry="upcoming.load"
      >
        <ul class="event-list">
          <li v-for="event in upcoming.data.value" :key="event.id">
            <EventRow :event="event" @open="openEventId = event.id" />
          </li>
        </ul>
      </PanelStatus>
    </section>

    <section class="ov-block">
      <header class="ov-head">
        <h2 class="h3">我的社群</h2>
        <RouterLink to="/me?tab=communities" class="ov-more">全部社群 →</RouterLink>
      </header>
      <PanelStatus
        :loading="myCommunities.loading.value"
        :error="myCommunities.error.value"
        :empty="myCommunities.data.value.length === 0"
        empty-title="還沒有加入任何社群"
        empty-text="到社群頁找一個感興趣的團體。"
        skeleton="tile"
        @retry="myCommunities.load"
      >
        <TileGrid>
          <div v-for="community in myCommunities.data.value" :key="community.id">
            <CommunityTile :community="community" />
          </div>
        </TileGrid>
      </PanelStatus>
    </section>

    <section v-if="profile" class="ov-block">
      <header class="ov-head">
        <h2 class="h3">我的標籤</h2>
        <RouterLink to="/me/profile/edit" class="ov-more">管理標籤 →</RouterLink>
      </header>
      <p v-if="profile.tags.length === 0" class="ov-muted">還沒有標籤，補上課程與技能會讓推薦更準。</p>
      <div v-else class="ov-tags">
        <TagChip
          v-for="item in profile.tags"
          :key="item.id"
          :label="item.tag.name"
          :category="item.tag.category"
          :kind="item.kind"
        />
      </div>
    </section>

    <SidePeek :open="openEventId !== null" title="活動詳情" @close="openEventId = null">
      <EventPanel
        v-if="openEventId !== null"
        :key="openEventId"
        :event-id="openEventId"
        @changed="upcoming.load"
      />
    </SidePeek>
  </div>
</template>

<style scoped>
.overview {
  display: grid;
  gap: var(--sp-7);
}

.ov-pending {
  display: grid;
  gap: var(--sp-4);
  padding: var(--sp-4);
  background: var(--accent-soft);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-lg);
}

.ov-pending-title {
  margin: 0;
  color: var(--ink);
}

.ov-count {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--sp-2);
  color: var(--ink);
  text-decoration: none;
}

.ov-count-num {
  font-family: var(--font-serif);
  font-size: var(--fs-display);
  font-weight: var(--fw-medium);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.ov-count-label {
  font-size: var(--fs-body);
  font-weight: var(--fw-medium);
}

.ov-invites {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border-radius: var(--r-md);
}

.ov-invite {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-3) var(--sp-4);
}

.ov-invite + .ov-invite {
  border-top: 1px solid var(--line);
}

.ov-invite-text {
  min-width: 0;
}

.ov-invite-title {
  margin: 0;
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
}

.ov-invite-meta {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.ov-invite-actions {
  display: flex;
  gap: var(--sp-2);
}

.ov-block {
  display: grid;
  gap: var(--sp-4);
}

.ov-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-3);
}

.ov-head .h3 {
  margin: 0;
}

.ov-more {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  font-size: var(--fs-small);
  color: var(--accent-ink);
  font-weight: var(--fw-medium);
  text-decoration: none;
}

.ov-muted {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.event-list {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ov-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}
</style>
