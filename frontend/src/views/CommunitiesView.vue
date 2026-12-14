<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter, type LocationQuery } from 'vue-router'
import { PhList, PhPlus } from '@phosphor-icons/vue'
import { getRecommendedCommunities, listCommunities } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunityCategory, CommunitySummary } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import CommunityFilters from '@/components/communities/CommunityFilters.vue'
import CommunityEventSwitch from '@/components/communities/CommunityEventSwitch.vue'
import CommunityTile from '@/components/domain/CommunityTile.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'

// ===== 篩選（URL query 為唯一來源，spec §12.2）=====
type SortKey = 'popular' | 'newest'
type VisibilityKey = 'public' | 'private'

interface Filters {
  q: string
  category: CommunityCategory | ''
  visibility: VisibilityKey | ''
  sort: SortKey
  mine: boolean
}

const CATEGORY_KEYS = Object.keys(COMMUNITY_CATEGORY_LABELS) as CommunityCategory[]
const PAGE_SIZE = 12
const RECOMMEND_LIMIT = 6

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

function queryString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function readFilters(query: LocationQuery): Filters {
  const category = queryString(query.category)
  const visibility = queryString(query.visibility)
  return {
    q: queryString(query.q).trim(),
    category: CATEGORY_KEYS.includes(category as CommunityCategory)
      ? (category as CommunityCategory)
      : '',
    visibility: visibility === 'public' || visibility === 'private' ? visibility : '',
    sort: queryString(query.sort) === 'newest' ? 'newest' : 'popular',
    mine: queryString(query.mine) === '1',
  }
}

const filters = computed(() => readFilters(route.query))
const filterKey = computed(() => JSON.stringify(filters.value))
const hasActiveFilter = computed(() => {
  const f = filters.value
  return f.q !== '' || f.category !== '' || f.visibility !== '' || f.sort !== 'popular' || f.mine
})

function patchFilters(patch: Partial<Filters>): void {
  const next = { ...filters.value, ...patch }
  router.replace({
    query: {
      q: next.q || undefined,
      category: next.category || undefined,
      visibility: next.visibility || undefined,
      sort: next.sort === 'newest' ? 'newest' : undefined,
      mine: next.mine ? '1' : undefined,
    },
  })
}

function clearFilters(): void {
  patchFilters({ q: '', category: '', visibility: '', sort: 'popular', mine: false })
}

// 分類由「熱門主題」負責，這裡只放其餘篩選
const FILTER_GROUPS = [
  {
    key: 'visibility',
    label: '公開／私密',
    options: [
      { value: 'public', label: '公開' },
      { value: 'private', label: '私密' },
    ],
  },
  {
    key: 'sort',
    label: '排序',
    options: [
      { value: 'popular', label: '最熱門' },
      { value: 'newest', label: '最新' },
    ],
  },
  {
    key: 'mine',
    label: '範圍',
    options: [{ value: 'mine', label: '只看我的社群' }],
  },
]

const filterModel = computed<Record<string, string>>(() => ({
  category: filters.value.category,
  visibility: filters.value.visibility,
  sort: filters.value.sort,
  mine: filters.value.mine ? 'mine' : '',
}))

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function onFilterUpdate(next: Record<string, string | string[]>): void {
  const visibility = firstValue(next.visibility)
  patchFilters({
    category: firstValue(next.category) as CommunityCategory | '',
    visibility: visibility === 'public' || visibility === 'private' ? visibility : '',
    sort: firstValue(next.sort) === 'newest' ? 'newest' : 'popular',
    mine: firstValue(next.mine) === 'mine',
  })
}

const draftQ = ref(filters.value.q)
watch(
  () => [route.name, filters.value.q] as const,
  ([name, q]) => {
    if (name !== 'communities') return
    draftQ.value = q
  },
)

function onSearch(value: string): void {
  patchFilters({ q: value.trim() })
}

// 手機：左下角浮動按鈕打開「主題與篩選」sheet
const sheetOpen = ref(false)
const activeCount = computed(() => {
  const f = filters.value
  return [f.category, f.visibility, f.sort === 'newest' ? 'newest' : '', f.mine ? 'mine' : ''].filter(Boolean).length
})

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.detail : '發生錯誤，請稍後再試'
}

// ===== 熱門主題：各分類的社群數（只取一次）=====
const topicCounts = ref<Partial<Record<CommunityCategory, number | null>>>({})

async function loadTopicCounts(): Promise<void> {
  await Promise.all(
    CATEGORY_KEYS.map(async (key) => {
      try {
        const res = await listCommunities({ category: key, page_size: 1 })
        topicCounts.value = { ...topicCounts.value, [key]: res.total }
      } catch {
        topicCounts.value = { ...topicCounts.value, [key]: null }
      }
    }),
  )
}

// ===== 推薦社群 =====
const recommended = ref<CommunitySummary[]>([])
const recStatus = ref<'loading' | 'ready' | 'error'>('loading')
const recError = ref('')

async function loadRecommended(): Promise<void> {
  recStatus.value = 'loading'
  try {
    recommended.value = await getRecommendedCommunities(RECOMMEND_LIMIT)
    recStatus.value = 'ready'
  } catch (error) {
    recError.value = messageOf(error)
    recStatus.value = 'error'
  }
}

// ===== 全部社群（依篩選條件分頁，載入更多）=====
const items = ref<CommunitySummary[]>([])
const total = ref(0)
const page = ref(0)
const listStatus = ref<'loading' | 'ready' | 'error'>('loading')
const listError = ref('')
const loadingMore = ref(false)
let listSeq = 0

async function fetchPage(reset: boolean): Promise<void> {
  const current = ++listSeq
  const f = filters.value
  const nextPage = reset ? 1 : page.value + 1
  if (reset) listStatus.value = 'loading'
  else loadingMore.value = true

  try {
    const res = await listCommunities({
      q: f.q || undefined,
      category: f.category || undefined,
      visibility: f.visibility || undefined,
      sort: f.sort,
      mine: f.mine ? true : undefined,
      page: nextPage,
      page_size: PAGE_SIZE,
    })
    if (current !== listSeq) return
    items.value = reset ? res.items : [...items.value, ...res.items]
    total.value = res.total
    page.value = nextPage
    listStatus.value = 'ready'
  } catch (error) {
    if (current !== listSeq) return
    if (reset) {
      listError.value = messageOf(error)
      listStatus.value = 'error'
    } else {
      toast.push({ text: messageOf(error), kind: 'error' })
    }
  } finally {
    if (current === listSeq) loadingMore.value = false
  }
}

function loadMore(): void {
  if (loadingMore.value) return
  void fetchPage(false)
}

// 離開本頁的轉場期間 query 可能已被別頁改寫，只在本頁路由時重新查詢
watch(
  () => [route.name, filterKey.value] as const,
  () => {
    if (route.name !== 'communities') return
    void fetchPage(true)
  },
  { immediate: true },
)

onMounted(() => {
  void loadTopicCounts()
  void loadRecommended()
})

const sectionTitle = computed(() => (filters.value.mine ? '我的社群' : '全部社群'))
const sectionEyebrow = computed(() =>
  listStatus.value === 'ready' ? `共 ${total.value} 個社群` : undefined,
)
</script>

<template>
  <section class="container communities">
    <!-- 手機沒有頂部導覽可到「活動」，保留切換；桌機與 header 重複，隱藏 -->
    <CommunityEventSwitch active="communities" class="communities__switch" />

    <div class="communities__layout">
      <aside class="communities__side" aria-label="主題與篩選">
        <CommunityFilters
          :counts="topicCounts"
          :groups="FILTER_GROUPS"
          :model-value="filterModel"
          :has-active="hasActiveFilter"
          @update:model-value="onFilterUpdate"
          @clear="clearFilters"
        />
      </aside>

      <div class="communities__main">
        <header class="communities__head">
          <SectionHeading :level="1" title="探索社群" />
          <SearchInput
            v-model="draftQ"
            class="communities__search"
            placeholder="搜尋社群或興趣主題"
            @submit="onSearch"
          />
        </header>

        <section class="communities__block">
      <SectionHeading :level="2" title="推薦社群" />

      <div v-if="recStatus === 'loading'" class="grouped" aria-busy="true">
        <div v-for="n in 3" :key="n" class="grouped__skeleton">
          <Skeleton shape="line" />
        </div>
      </div>

      <EmptyState
        v-else-if="recStatus === 'error'"
        title="推薦社群載入失敗"
        :text="recError"
      >
        <template #action>
          <PillButton variant="outline" @click="loadRecommended">重試</PillButton>
        </template>
      </EmptyState>

      <EmptyState
        v-else-if="recommended.length === 0"
        title="目前沒有推薦社群"
        text="先去建立一個社群，或看看全部社群。"
      />

      <div v-else class="grouped">
        <CommunityTile v-for="community in recommended" :key="community.id" :community="community" />
      </div>
    </section>

        <section class="communities__block">
      <SectionHeading
        :level="2"
        :title="sectionTitle"
        :eyebrow="sectionEyebrow"
      >
        <template v-if="hasActiveFilter" #actions>
          <PillButton variant="ghost" size="sm" @click="clearFilters">清除篩選</PillButton>
        </template>
      </SectionHeading>

      <div v-if="listStatus === 'loading'" class="grouped" aria-busy="true">
        <div v-for="n in 6" :key="n" class="grouped__skeleton">
          <Skeleton shape="line" />
        </div>
      </div>

      <EmptyState
        v-else-if="listStatus === 'error'"
        title="社群列表載入失敗"
        :text="listError"
      >
        <template #action>
          <PillButton variant="outline" @click="fetchPage(true)">重試</PillButton>
        </template>
      </EmptyState>

      <EmptyState
        v-else-if="items.length === 0"
        title="找不到符合條件的社群"
        text="換個關鍵字或分類試試，或建立一個新社群。"
      >
        <template #action>
          <PillButton :to="{ name: 'community-new' }" variant="outline">建立社群</PillButton>
        </template>
      </EmptyState>

      <template v-else>
        <div class="grouped">
          <CommunityTile v-for="community in items" :key="community.id" :community="community" />
        </div>

        <div v-if="items.length < total" class="communities__more">
          <PillButton variant="outline" :loading="loadingMore" @click="loadMore">載入更多</PillButton>
        </div>
      </template>
    </section>
      </div>
    </div>

    <button
      type="button"
      class="communities-fab communities-fab--menu"
      aria-label="主題與篩選"
      aria-haspopup="dialog"
      @click="sheetOpen = true"
    >
      <PhList :size="22" weight="bold" aria-hidden="true" />
      <span v-if="activeCount > 0" class="communities-fab__count" aria-hidden="true">{{ activeCount }}</span>
    </button>
    <RouterLink :to="{ name: 'community-new' }" class="communities-fab communities-fab--add" aria-label="建立社群">
      <PhPlus :size="24" weight="bold" aria-hidden="true" />
    </RouterLink>

    <BottomSheet :open="sheetOpen" label="主題與篩選" @close="sheetOpen = false">
      <div class="communities__sheet">
        <CommunityFilters
          :counts="topicCounts"
          :groups="FILTER_GROUPS"
          :model-value="filterModel"
          :has-active="hasActiveFilter"
          @update:model-value="onFilterUpdate"
          @clear="clearFilters"
        />
        <PillButton variant="solid" @click="sheetOpen = false">完成</PillButton>
      </div>
    </BottomSheet>
  </section>
</template>

<style scoped>
.communities {
  padding-bottom: var(--section-y);
}

.communities__switch {
  margin-top: var(--sp-4);
}

.communities__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-7, 32px);
}

/* 手機：主題與篩選收進左下角按鈕，第一眼只看到社群 */
.communities__side {
  display: none;
}

.communities__main {
  min-width: 0;
}

.communities__head {
  display: grid;
  gap: var(--sp-4);
  padding-top: var(--sp-4);
}

.communities__search {
  width: 100%;
}

.communities__block {
  display: grid;
  gap: var(--sp-4);
  margin-top: var(--section-y);
  min-width: 0;
}

.communities__sheet {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  padding-top: var(--sp-2);
}

/* 浮動圓形按鈕：左下＝主題與篩選（只在手機），右下＝建立社群 */
.communities-fab {
  position: fixed;
  bottom: calc(var(--tabbar-space) + 8px);
  z-index: 20;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  padding: 0;
  color: var(--ink);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-pill);
  box-shadow: var(--shadow-2);
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition:
    transform var(--dur-press) var(--ease-out),
    background var(--dur-fast) var(--ease-out);
}

.communities-fab:active {
  transform: scale(0.94);
}

.communities-fab:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.communities-fab--menu {
  left: var(--page-x);
  background: var(--surface);
}

.communities-fab--add {
  right: var(--page-x);
  background: var(--accent);
}

.communities-fab__count {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 20px;
  padding-inline: 5px;
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  line-height: 20px;
  color: var(--on-ink);
  background: var(--ink);
  border-radius: var(--r-pill);
}

@media (hover: hover) and (pointer: fine) {
  .communities-fab--add:hover {
    background: var(--accent-strong);
  }

  .communities-fab--menu:hover {
    background: var(--fill);
  }
}

@media (min-width: 768px) {
  .communities__switch {
    display: none;
  }

  .communities-fab--add {
    right: 32px;
    bottom: 32px;
    width: 60px;
    height: 60px;
  }

  .communities-fab--menu {
    display: none;
  }
}

/* 桌機：主題與篩選固定在左側 */
@media (min-width: 1024px) {
  .communities__layout {
    grid-template-columns: 240px minmax(0, 1fr);
  }

  .communities__side {
    position: sticky;
    top: calc(var(--nav-h) + 40px);
    display: block;
    align-self: start;
    max-height: calc(100dvh - var(--nav-h) - 64px);
    padding-top: var(--sp-4);
    overflow-y: auto;
    scrollbar-width: thin;
  }
}

/* 768–1023：沒有側欄空間，同樣用左下角按鈕 */
@media (min-width: 768px) and (max-width: 1023px) {
  .communities-fab--menu {
    display: inline-flex;
    left: 32px;
    bottom: 32px;
  }
}

.communities__more {
  display: flex;
  justify-content: center;
  margin-top: var(--sp-2);
}

/* §3.3 grouped list：surface 底＋r-lg，列間 1px line（首尾不畫） */
.grouped {
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--surface);
}

.grouped > :deep(* + *) {
  border-top: 1px solid var(--line);
}

.grouped__skeleton {
  padding: var(--sp-6) var(--sp-4);
}
</style>
