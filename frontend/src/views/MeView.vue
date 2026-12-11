<script setup lang="ts">
import { computed, ref, watch, type Component } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  PhArticle,
  PhBookmarkSimple,
  PhCalendarBlank,
  PhCaretRight,
  PhGearSix,
  PhHandshake,
  PhMedal,
  PhSquaresFour,
  PhSwap,
  PhTicket,
  PhUserCircle,
  PhUsersThree,
} from '@phosphor-icons/vue'
import { getProfile } from '@/api/users'
import { errorMessage } from '@/components/me/useLoader'
import type { Profile } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useCountersStore } from '@/stores/counters'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import MeHeader from '@/components/me/MeHeader.vue'
import SubPageBar from '@/components/me/SubPageBar.vue'
import MeOverview from '@/components/me/MeOverview.vue'
import SavedPeoplePanel from '@/components/me/SavedPeoplePanel.vue'
import SavedPostsPanel from '@/components/me/SavedPostsPanel.vue'
import MyPostsPanel from '@/components/me/MyPostsPanel.vue'
import MyCommunitiesPanel from '@/components/me/MyCommunitiesPanel.vue'
import MyEventsPanel from '@/components/me/MyEventsPanel.vue'
import ExchangePanel from '@/components/me/ExchangePanel.vue'
import BadgesPanel from '@/components/me/BadgesPanel.vue'

interface MeRow {
  key: string
  label: string
  icon: Component
  to: string
  value?: string
}

// 子視圖（?tab=）：key 與舊的 8 個分頁相同，深連結不變
const TAB_LABELS: Record<string, string> = {
  overview: '總覽',
  'saved-people': '收藏人物',
  'saved-posts': '收藏貼文',
  'my-posts': '我的貼文',
  communities: '我的社群',
  events: '我的活動',
  exchanges: '交流紀錄',
  badges: 'Badge',
}

const route = useRoute()
const auth = useAuthStore()
const counters = useCountersStore()

const profile = ref<Profile | null>(null)
const profileError = ref('')

function readTab(): string | null {
  const raw = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  return raw && raw in TAB_LABELS ? raw : null
}

// 離開本頁的轉場期間 route 已是別頁（query.tab 不存在會回到列表），不能讓子視圖因此換掉而觸發載入，故只在本頁路由時更新
const activeTab = ref<string | null>(readTab())
watch(() => [route.name, route.query.tab] as const, () => {
  if (route.name === 'me') activeTab.value = readTab()
}, { immediate: true })

const activeLabel = computed(() => (activeTab.value ? TAB_LABELS[activeTab.value] : ''))

const meId = computed(() => auth.me?.id ?? null)

function tabTo(key: string): string {
  return `/me?tab=${key}`
}

const pendingText = computed(() => {
  const n = counters.counters.pending_invitations
  return n > 0 ? `${n} 則待回覆` : undefined
})

const groups = computed<MeRow[][]>(() => [
  [
    { key: 'overview', label: '總覽與待處理', icon: PhSquaresFour, to: tabTo('overview'), value: pendingText.value },
    { key: 'connections', label: '我的連結', icon: PhHandshake, to: '/connections' },
    { key: 'calendar', label: '行事曆', icon: PhCalendarBlank, to: '/me/calendar' },
  ],
  [
    { key: 'saved-people', label: '收藏人物', icon: PhUserCircle, to: tabTo('saved-people') },
    { key: 'saved-posts', label: '收藏貼文', icon: PhBookmarkSimple, to: tabTo('saved-posts') },
    { key: 'my-posts', label: '我的貼文', icon: PhArticle, to: tabTo('my-posts') },
    { key: 'communities', label: '我的社群', icon: PhUsersThree, to: tabTo('communities') },
    { key: 'events', label: '我的活動', icon: PhTicket, to: tabTo('events') },
  ],
  [
    { key: 'exchanges', label: '交流紀錄', icon: PhSwap, to: tabTo('exchanges') },
    { key: 'badges', label: 'Badge', icon: PhMedal, to: tabTo('badges') },
  ],
  [{ key: 'settings', label: '設定', icon: PhGearSix, to: '/me/settings' }],
])

async function loadProfile(): Promise<void> {
  const id = meId.value
  if (id === null) return
  try {
    profile.value = await getProfile(id)
    profileError.value = ''
  } catch (e) {
    profileError.value = errorMessage(e, '個人資料載入失敗')
  }
}

// auth.me 可能晚於掛載才就緒，所以監看 id
watch(meId, (id) => {
  if (id !== null) void loadProfile()
}, { immediate: true })
</script>

<template>
  <section class="me-page container">
    <!-- 子視圖：返回「我的」＋對應面板 -->
    <template v-if="activeTab">
      <SubPageBar :title="activeLabel" />
      <div class="me-body" role="region" :aria-label="activeLabel">
        <template v-if="auth.me">
          <MeOverview v-if="activeTab === 'overview'" :profile="profile" />
          <SavedPeoplePanel v-else-if="activeTab === 'saved-people'" />
          <SavedPostsPanel v-else-if="activeTab === 'saved-posts'" />
          <MyPostsPanel v-else-if="activeTab === 'my-posts'" :user-id="auth.me.id" />
          <MyCommunitiesPanel v-else-if="activeTab === 'communities'" />
          <MyEventsPanel v-else-if="activeTab === 'events'" />
          <ExchangePanel v-else-if="activeTab === 'exchanges'" @changed="loadProfile" />
          <BadgesPanel v-else-if="activeTab === 'badges'" />
        </template>
      </div>
    </template>

    <!-- 根：頭像區＋iOS 設定式分組列表 -->
    <template v-else>
      <div v-if="!profile && !profileError" class="me-status" role="status" aria-busy="true" aria-label="載入中">
        <Skeleton shape="avatar" />
        <Skeleton shape="line" />
      </div>
      <div v-else-if="!profile" class="me-status">
        <p class="me-error">{{ profileError }}</p>
        <PillButton size="sm" variant="outline" @click="loadProfile">重新載入</PillButton>
      </div>
      <MeHeader v-else :profile="profile" />

      <nav class="me-groups" aria-label="個人中心">
        <ul v-for="(group, gi) in groups" :key="gi" class="me-group">
          <li v-for="row in group" :key="row.key">
            <RouterLink :to="row.to" class="me-row">
              <span class="me-row-icon"><component :is="row.icon" :size="20" aria-hidden="true" /></span>
              <span class="me-row-label">{{ row.label }}</span>
              <span v-if="row.value" class="me-row-value">{{ row.value }}</span>
              <PhCaretRight :size="16" class="me-row-chevron" aria-hidden="true" />
            </RouterLink>
          </li>
        </ul>
      </nav>
    </template>
  </section>
</template>

<style scoped>
.me-page {
  display: grid;
  gap: var(--sp-6);
  align-content: start;
  max-width: 720px;
  padding-top: var(--sp-4);
  padding-bottom: var(--section-y);
}

.me-status {
  display: grid;
  gap: var(--sp-4);
  padding-top: var(--sp-6);
}

.me-error {
  color: var(--danger);
}

.me-body {
  min-width: 0;
  min-height: 240px;
}

.me-groups {
  display: grid;
  gap: var(--sp-5);
}

.me-group {
  margin: 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  overflow: hidden;
}

.me-group li + li {
  border-top: 1px solid var(--line);
}

.me-row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 56px;
  padding: var(--sp-2) var(--sp-4);
  color: var(--ink);
  text-decoration: none;
  transition: background-color var(--dur-fast) var(--ease-out);
}

.me-row:active {
  background: var(--fill);
}

@media (hover: hover) and (pointer: fine) {
  .me-row:hover {
    background: var(--fill);
  }
}

.me-row-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  border-radius: var(--r-sm);
  background: var(--fill);
}

.me-row-label {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-body);
  font-weight: var(--fw-medium);
}

.me-row-value {
  flex: none;
  padding: 2px var(--sp-2);
  border-radius: var(--r-pill);
  background: var(--sand-1);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
}

.me-row-chevron {
  flex: none;
  color: var(--muted);
}
</style>
