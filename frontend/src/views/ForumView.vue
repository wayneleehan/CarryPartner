<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { PhPlus, PhSlidersHorizontal } from '@phosphor-icons/vue'
import { listPosts } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { PostCategory, PostMode, PostQuery, PostSummary, RecruitStatus } from '@/api/types'
import { POST_CATEGORY_LABELS, POST_SUBCATEGORIES, RECRUIT_STATUS_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import TagChip from '@/components/ui/TagChip.vue'
import PostTile from '@/components/domain/PostTile.vue'
import CategoryChips from '@/components/forum/CategoryChips.vue'
import ForumFilterPanel from '@/components/forum/ForumFilterPanel.vue'

const PAGE_SIZE = 12
const CATEGORY_KEYS = Object.keys(POST_CATEGORY_LABELS) as PostCategory[]
const RECRUIT_OPTIONS = Object.entries(RECRUIT_STATUS_LABELS) as [RecruitStatus, string][]

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

// ----- URL query 即篩選條件（條件同步 URL，重新整理或分享連結都保留） -----
function readQuery(key: string): string {
  const value = route.query[key]
  return typeof value === 'string' ? value.trim() : ''
}

function pick<T extends string>(value: string, allowed: readonly T[]): T | '' {
  return (allowed as readonly string[]).includes(value) ? (value as T) : ''
}

const filters = computed(() => {
  const category = pick<PostCategory>(readQuery('category'), CATEGORY_KEYS)
  return {
    q: readQuery('q'),
    category,
    subcategory: category ? readQuery('subcategory') : '',
    mode: pick<PostMode>(readQuery('mode'), ['online', 'offline']),
    recruit_status:
      category === 'recruit' ? pick<RecruitStatus>(readQuery('recruit_status'), Object.keys(RECRUIT_STATUS_LABELS) as RecruitStatus[]) : '',
    sort: readQuery('sort') === 'popular' ? ('popular' as const) : ('newest' as const),
    tag: readQuery('tag'),
  }
})

/** 合併 query：值為空者移除（undefined）。 */
function patchQuery(patch: Record<string, string | undefined>): void {
  const next: LocationQueryRaw = { ...route.query }
  for (const [key, value] of Object.entries(patch)) {
    if (value) next[key] = value
    else delete next[key]
  }
  void router.replace({ query: next })
}

function onCategory(key: string): void {
  const category = key === 'all' ? undefined : key
  // 切換分類時子分類與招募狀態不適用於新分類，一併清除
  patchQuery({ category, subcategory: undefined, recruit_status: undefined })
}

// ----- 搜尋框 -----
const searchText = ref(filters.value.q)
watch(
  () => filters.value.q,
  (q) => {
    searchText.value = q
  },
)

function onSearch(): void {
  patchQuery({ q: searchText.value.trim() || undefined })
}

// ----- 次要篩選列（純文字） -----
const filterGroups = computed(() => {
  const groups: { key: string; label: string; options: { value: string; label: string }[] }[] = []
  const category = filters.value.category
  if (category) {
    groups.push({
      key: 'subcategory',
      label: '子分類',
      options: POST_SUBCATEGORIES[category].map((s) => ({ value: s, label: s })),
    })
  }
  groups.push({
    key: 'mode',
    label: '形式',
    options: [
      { value: 'online', label: '線上' },
      { value: 'offline', label: '實體' },
    ],
  })
  if (category === 'recruit') {
    groups.push({
      key: 'recruit_status',
      label: '招募狀態',
      options: RECRUIT_OPTIONS.map(([value, label]) => ({ value, label })),
    })
  }
  groups.push({
    key: 'sort',
    label: '排序',
    options: [
      { value: 'newest', label: '最新' },
      { value: 'popular', label: '熱門' },
    ],
  })
  return groups
})

const filterValue = computed(() => ({
  subcategory: filters.value.subcategory,
  mode: filters.value.mode,
  recruit_status: filters.value.recruit_status,
  sort: filters.value.sort,
}))

function onFilterUpdate(value: Record<string, string>): void {
  const pickValue = (key: string): string | undefined => value[key] || undefined
  const sort = pickValue('sort')
  patchQuery({
    subcategory: pickValue('subcategory'),
    mode: pickValue('mode'),
    recruit_status: pickValue('recruit_status'),
    // 預設排序（最新）不寫進 URL
    sort: sort === 'newest' ? undefined : sort,
  })
}

// ----- 篩選面板（按下「篩選」才在搜尋列下方展開；有條件時預設展開） -----
/** 已套用的篩選數（含分類；排序為預設「最新」不算）。 */
const activeFilterCount = computed(() => {
  const f = filters.value
  return [f.category, f.subcategory, f.mode, f.recruit_status, f.sort === 'popular' ? 'popular' : ''].filter(Boolean)
    .length
})
const filterOpen = ref(false)

function clearFilters(): void {
  patchQuery({
    category: undefined,
    subcategory: undefined,
    mode: undefined,
    recruit_status: undefined,
    sort: undefined,
  })
}

function clearTag(): void {
  patchQuery({ tag: undefined })
}

// ----- 資料載入 -----
const posts = ref<PostSummary[]>([])
const total = ref(0)
const page = ref(0)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref<string | null>(null)
let requestSeq = 0

function buildQuery(pageNo: number): PostQuery {
  const f = filters.value
  return {
    q: f.q || undefined,
    category: f.category || undefined,
    subcategory: f.subcategory || undefined,
    mode: f.mode || undefined,
    recruit_status: f.recruit_status || undefined,
    tag: f.tag || undefined,
    sort: f.sort,
    page: pageNo,
    page_size: PAGE_SIZE,
  }
}

async function fetchPage(pageNo: number): Promise<void> {
  const seq = ++requestSeq
  const isFirst = pageNo === 1
  if (isFirst) {
    loading.value = true
    error.value = null
    posts.value = []
  } else {
    loadingMore.value = true
  }
  try {
    const res = await listPosts(buildQuery(pageNo))
    if (seq !== requestSeq) return
    posts.value = isFirst ? res.items : [...posts.value, ...res.items]
    total.value = res.total
    page.value = pageNo
  } catch (e) {
    if (seq !== requestSeq) return
    const message = e instanceof ApiError ? e.detail : '貼文載入失敗'
    if (isFirst) error.value = message
    else toast.push({ text: message, kind: 'error' })
  } finally {
    if (seq === requestSeq) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

function reload(): Promise<void> {
  return fetchPage(1)
}

function loadMore(): void {
  if (loadingMore.value) return
  void fetchPage(page.value + 1)
}

// 任何篩選變動（含 URL 直接改動、上一頁返回）都重新查第一頁
// App.vue 使用 <Transition mode="out-in">：離開中的頁面仍會收到 route 變動，故只在本頁路由時載入
watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'forum') return
    void reload()
  },
  { immediate: true },
)

const newPostTo = computed(() => ({
  name: 'post-new',
  query: filters.value.category ? { category: filters.value.category } : {},
}))

const activeCategory = computed<PostCategory | 'all'>(() => filters.value.category || 'all')
const SKELETON_COUNT = 6
</script>

<template>
  <div class="container forum">
    <SectionHeading title="論壇" :level="1" />

    <div class="forum-controls">
      <div class="forum-search">
        <SearchInput v-model="searchText" class="forum-search__input" placeholder="搜尋標題或關鍵字" @submit="onSearch" />
        <PillButton
          class="forum-filter-btn"
          :class="{ 'is-open': filterOpen }"
          variant="outline"
          size="sm"
          :aria-expanded="filterOpen ? 'true' : 'false'"
          aria-controls="forum-filter-panel"
          @click="filterOpen = !filterOpen"
        >
          <PhSlidersHorizontal :size="16" aria-hidden="true" />
          篩選<span v-if="activeFilterCount > 0" class="forum-filter-btn__count">{{ activeFilterCount }}</span>
        </PillButton>
      </div>

      <Transition name="forum-panel">
        <ForumFilterPanel
          v-if="filterOpen"
          id="forum-filter-panel"
          :groups="filterGroups"
          :model-value="filterValue"
          @update:model-value="onFilterUpdate"
          @clear="clearFilters"
        >
          <CategoryChips :model-value="activeCategory" @update:model-value="onCategory" />
        </ForumFilterPanel>
      </Transition>

      <div v-if="filters.tag" class="forum-tag">
        <span class="forum-tag__label">標籤篩選</span>
        <TagChip :label="filters.tag" removable size="sm" @remove="clearTag" />
      </div>
    </div>

    <section class="forum-results" aria-live="polite">
      <ul v-if="loading" class="forum-grid forum-skeletons" aria-busy="true">
        <li v-for="n in SKELETON_COUNT" :key="n" class="forum-skeleton" aria-hidden="true" />
      </ul>

      <EmptyState v-else-if="error" title="載入失敗" :text="error" emoji="load-failed">
        <template #action>
          <PillButton variant="outline" @click="reload">重新載入</PillButton>
        </template>
      </EmptyState>

      <EmptyState
        v-else-if="posts.length === 0"
        title="還沒有符合條件的貼文"
        text="換個篩選條件試試，或發布第一篇貼文。"
        emoji="no-results"
      >
        <template #action>
          <PillButton :to="newPostTo" variant="solid">發布貼文</PillButton>
        </template>
      </EmptyState>

      <template v-else>
        <ul class="forum-grid">
          <li v-for="post in posts" :key="post.id">
            <PostTile :post="post" />
          </li>
        </ul>

        <div class="forum-more">
          <p class="forum-more__count">已顯示 {{ posts.length }} / {{ total }} 篇</p>
          <PillButton
            v-if="posts.length < total"
            variant="outline"
            :loading="loadingMore"
            @click="loadMore"
          >
            載入更多
          </PillButton>
        </div>
      </template>
    </section>

    <RouterLink :to="newPostTo" class="forum-fab" aria-label="發布貼文">
      <PhPlus :size="24" weight="bold" aria-hidden="true" />
    </RouterLink>
  </div>
</template>

<style scoped>
.forum {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  padding-top: var(--section-y);
  padding-bottom: var(--section-y);
  min-width: 0;
}


.forum-controls {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  min-width: 0;
}

.forum-search {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
}

.forum-search__input {
  flex: 1 1 auto;
  min-width: 0;
}

.forum-filter-btn {
  flex: none;
}

.forum-filter-btn__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: 6px;
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--on-ink);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
}

.forum-tag {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.forum-tag__label {
  font-size: var(--fs-small);
  color: var(--muted);
}

.forum-results {
  min-width: 0;
}

.forum-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gap);
  margin: 0;
  padding: 0;
  list-style: none;
}

.forum-grid > li {
  min-width: 0;
}

.forum-skeleton {
  height: 132px;
  border-radius: var(--r-lg);
  background: var(--fill);
  animation: forum-pulse 900ms var(--ease-in-out) infinite alternate;
}

@keyframes forum-pulse {
  from {
    opacity: 0.5;
  }
  to {
    opacity: 1;
  }
}

.forum-more {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-3);
  margin-top: var(--sp-7);
}

.forum-more__count {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

/* 發文 FAB：accent 圓形「+」；手機停在浮動 tab pill 上方，不遮 tab */
.forum-fab {
  position: fixed;
  right: var(--page-x);
  bottom: calc(var(--tabbar-space) + 8px);
  z-index: 20;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border: 1px solid var(--accent-line);
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--ink);
  box-shadow: var(--shadow-2);
  text-decoration: none;
  touch-action: manipulation;
  -webkit-touch-callout: none;
  user-select: none;
  transition:
    transform var(--dur-press) var(--ease-out),
    background var(--dur-fast) var(--ease-out);
}

.forum-fab:active {
  transform: scale(0.94);
  background: var(--accent-strong);
}

.forum-fab:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .forum-fab:hover {
    background: var(--accent-strong);
  }
}

.forum-filter-btn.is-open {
  background: var(--mint-1);
  border-color: var(--ink);
}

.forum-panel-enter-active,
.forum-panel-leave-active {
  transition:
    opacity var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
}

.forum-panel-enter-from,
.forum-panel-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (min-width: 768px) {
  .forum {
    gap: var(--sp-5);
  }

  .forum-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  /* 桌機沒有底部 tab：FAB 貼右下角 */
  .forum-fab {
    right: 32px;
    bottom: 32px;
    width: 60px;
    height: 60px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .forum-skeleton {
    animation: none;
  }
}
</style>
