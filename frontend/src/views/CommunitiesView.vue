<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { getRecommendedCommunities, listCommunities } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunityCategory, CommunitySummary } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import CommunityCategoryGrid from '@/components/communities/CommunityCategoryGrid.vue'
import CommunityEventSwitch from '@/components/communities/CommunityEventSwitch.vue'
import CommunityTile from '@/components/domain/CommunityTile.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import TextFilterBar from '@/components/ui/TextFilterBar.vue'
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

const FILTER_GROUPS = [
  {
    key: 'category',
    label: '分類',
    options: CATEGORY_KEYS.map((key) => ({ value: key, label: COMMUNITY_CATEGORY_LABELS[key] })),
  },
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

function onTopicSelect(category: CommunityCategory): void {
  patchFilters({ category: filters.value.category === category ? '' : category })
}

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
    <header class="communities__head">
      <CommunityEventSwitch active="communities" />
      <SectionHeading :level="1" title="探索社群">
        <template #actions>
          <PillButton :to="{ name: 'community-new' }" variant="outline" size="md">建立社群</PillButton>
        </template>
      </SectionHeading>
      <p class="communities__sub">找到有共同興趣、目標與學習方向的人。</p>
      <div class="communities__search">
        <SearchInput
          v-model="draftQ"
          placeholder="搜尋社群或興趣主題"
          @submit="onSearch"
        />
      </div>
    </header>

    <section class="communities__block">
      <SectionHeading :level="2" title="熱門主題" />
      <div class="communities__topics">
        <CommunityCategoryGrid
          :counts="topicCounts"
          :active="filters.category"
          @select="onTopicSelect"
        />
      </div>
    </section>

    <section class="communities__block">
      <TextFilterBar :groups="FILTER_GROUPS" :model-value="filterModel" @update:model-value="onFilterUpdate" />
    </section>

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
  </section>
</template>

<style scoped>
.communities {
  padding-bottom: var(--section-y);
}

.communities__head {
  display: grid;
  justify-items: start;
  gap: var(--sp-4);
  padding-top: var(--sp-4);
}

.communities__head > :deep(.section-heading) {
  justify-self: stretch;
}

.communities__sub {
  margin: 0;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--muted);
}

.communities__search {
  width: 100%;
  max-width: 720px;
}

.communities__block {
  display: grid;
  gap: var(--sp-4);
  margin-top: var(--section-y);
  min-width: 0;
}

.communities__topics {
  /* 手機橫向捲動貼齊螢幕邊緣 */
  margin-inline: calc(var(--page-x) * -1);
  padding-inline: var(--page-x);
  min-width: 0;
}

.communities__topics :deep(.cat-grid) {
  scroll-padding-inline: var(--page-x);
}

@media (min-width: 1024px) {
  .communities__topics {
    margin-inline: 0;
    padding-inline: 0;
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
