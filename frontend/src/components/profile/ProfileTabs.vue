<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listCommunities } from '@/api/communities'
import { listPosts } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { CommunitySummary, PostSummary, Profile } from '@/api/types'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Tabs from '@/components/ui/Tabs.vue'
import TileGrid from '@/components/ui/TileGrid.vue'
import CommunityTile from '@/components/domain/CommunityTile.vue'
import PostTile from '@/components/domain/PostTile.vue'
import ProfileTagPanel from './ProfileTagPanel.vue'

type TabKey = 'have' | 'want' | 'posts' | 'communities'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'have', label: '會的' },
  { key: 'want', label: '想學的' },
  { key: 'posts', label: '貼文' },
  { key: 'communities', label: '社群' },
]
const TAB_KEYS = TABS.map((t) => t.key)
const PAGE_SIZE = 30
const SKELETON_COUNT = 3

const props = defineProps<{ profile: Profile }>()

const route = useRoute()
const router = useRouter()

// 目前分頁以 query `tab` 為準（可分享、重新整理後保留）；不合法的值退回「會的」
const activeTab = computed<TabKey>(() => {
  const raw = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  return TAB_KEYS.includes(raw as TabKey) ? (raw as TabKey) : 'have'
})

function selectTab(key: string): void {
  if (key === activeTab.value) return
  void router.replace({ query: { ...route.query, tab: key } })
}

interface AsyncList<T> {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: T[]
  error: string
}

// 列表只在第一次進入該分頁時載入；之後切換分頁不重打 API
const posts = reactive<AsyncList<PostSummary>>({ status: 'idle', items: [], error: '' })
const communities = reactive<AsyncList<CommunitySummary>>({ status: 'idle', items: [], error: '' })

function errorText(e: unknown): string {
  return e instanceof ApiError ? e.detail : '載入失敗，請稍後再試'
}

async function loadPosts(): Promise<void> {
  if (posts.status === 'loading' || posts.status === 'ready') return
  posts.status = 'loading'
  posts.error = ''
  try {
    const page = await listPosts({ author_id: props.profile.id, page_size: PAGE_SIZE })
    posts.items = page.items
    posts.status = 'ready'
  } catch (e: unknown) {
    posts.error = errorText(e)
    posts.status = 'error'
  }
}

async function loadCommunities(): Promise<void> {
  if (communities.status === 'loading' || communities.status === 'ready') return
  communities.status = 'loading'
  communities.error = ''
  try {
    const page = await listCommunities({ member_id: props.profile.id, page_size: PAGE_SIZE })
    communities.items = page.items
    communities.status = 'ready'
  } catch (e: unknown) {
    communities.error = errorText(e)
    communities.status = 'error'
  }
}

// 離開個人頁的轉場期間 query.tab 可能已被別頁改寫，只在本頁路由時載入
watch(
  activeTab,
  (tab) => {
    if (route.name !== 'user-profile') return
    if (tab === 'posts') void loadPosts()
    if (tab === 'communities') void loadCommunities()
  },
  { immediate: true },
)

function retry(): void {
  if (activeTab.value === 'posts') {
    posts.status = 'idle'
    void loadPosts()
  } else if (activeTab.value === 'communities') {
    communities.status = 'idle'
    void loadCommunities()
  }
}
</script>

<template>
  <div class="profile-tabs">
    <Tabs
      :tabs="TABS"
      variant="segmented"
      :model-value="activeTab"
      aria-label="個人檔案內容"
      @update:model-value="selectTab"
    />

    <div class="profile-tabs__panel" role="tabpanel" :aria-label="TABS.find((t) => t.key === activeTab)?.label">
      <ProfileTagPanel
        v-if="activeTab === 'have' || activeTab === 'want'"
        :kind="activeTab"
        :profile="profile"
      />

      <template v-else-if="activeTab === 'posts'">
        <TileGrid v-if="posts.status === 'ready' && posts.items.length" :cols="{ base: 1, sm: 2, lg: 3 }">
          <PostTile v-for="post in posts.items" :key="post.id" :post="post" />
        </TileGrid>
        <TileGrid v-else-if="posts.status === 'loading' || posts.status === 'idle'" :cols="{ base: 1, sm: 2, lg: 3 }">
          <Skeleton v-for="n in SKELETON_COUNT" :key="n" shape="tile" />
        </TileGrid>
        <EmptyState v-else-if="posts.status === 'error'" emoji="load-failed" title="貼文載入失敗" :text="posts.error">
          <template #action><PillButton size="sm" @click="retry">重新載入</PillButton></template>
        </EmptyState>
        <EmptyState v-else emoji="no-results" title="還沒有發布貼文" />
      </template>

      <template v-else-if="activeTab === 'communities'">
        <TileGrid v-if="communities.status === 'ready' && communities.items.length" :cols="{ base: 1, sm: 2, lg: 3 }">
          <CommunityTile
            v-for="community in communities.items"
            :key="community.id"
            :community="community"
          />
        </TileGrid>
        <TileGrid v-else-if="communities.status === 'loading' || communities.status === 'idle'" :cols="{ base: 1, sm: 2, lg: 3 }">
          <Skeleton v-for="n in SKELETON_COUNT" :key="n" shape="tile" />
        </TileGrid>
        <EmptyState v-else-if="communities.status === 'error'" emoji="load-failed" title="社群載入失敗" :text="communities.error">
          <template #action><PillButton size="sm" @click="retry">重新載入</PillButton></template>
        </EmptyState>
        <EmptyState v-else emoji="no-community" title="還沒有加入任何社群" />
      </template>
    </div>
  </div>
</template>

<style scoped>
.profile-tabs {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}

.profile-tabs__panel {
  min-width: 0;
}
</style>
