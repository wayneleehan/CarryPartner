<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { PhSlidersHorizontal } from '@phosphor-icons/vue'
import { searchPeople } from '@/api/discover'
import type { UserCard } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import PersonCard from '@/components/domain/PersonCard.vue'
import PeopleFilters from '@/components/explore/PeopleFilters.vue'
import {
  readFilters,
  toErrorText,
  toPeopleQuery,
  writeQuery,
  type FilterValues,
} from '@/components/explore/helpers'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'

const PAGE_SIZE = 12
const SKELETON_COUNT = 6

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

// 篩選條件以 URL query 為單一來源（重新整理後保留）
const values = computed<FilterValues>(() => readFilters(route.query))
const filterKey = computed(() => JSON.stringify(values.value))

const items = ref<UserCard[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const loadingMore = ref(false)
const failed = ref(false)
// 每次條件變動或重新載入都遞增；舊的回應若過期就丟棄
let seq = 0

// 已套用的條件數（預設排序「媒合度」不算）
const activeCount = computed(
  () =>
    Object.entries(values.value).filter(([key, v]) => Boolean(v) && !(key === 'sort' && v === 'match'))
      .length,
)
const filterOpen = ref(false)

const hasMore = computed(() => items.value.length < total.value)

async function loadFirst(): Promise<void> {
  const id = ++seq
  loading.value = true
  failed.value = false
  items.value = []
  total.value = 0
  page.value = 1
  try {
    const data = await searchPeople(toPeopleQuery(values.value, 1, PAGE_SIZE))
    if (id !== seq) return
    items.value = data.items
    total.value = data.total
  } catch (err) {
    if (id !== seq) return
    failed.value = true
    toast.push({ text: toErrorText(err), kind: 'error' })
  } finally {
    if (id === seq) loading.value = false
  }
}

async function loadMore(): Promise<void> {
  const id = seq
  const next = page.value + 1
  loadingMore.value = true
  try {
    const data = await searchPeople(toPeopleQuery(values.value, next, PAGE_SIZE))
    if (id !== seq) return
    items.value = [...items.value, ...data.items]
    total.value = data.total
    page.value = next
  } catch (err) {
    if (id !== seq) return
    toast.push({ text: toErrorText(err), kind: 'error' })
  } finally {
    loadingMore.value = false
  }
}

// 離開 /people 時 query 仍可能變動，只在本頁才載入
watch(
  filterKey,
  () => {
    if (route.name === 'people') loadFirst()
  },
  { immediate: true },
)

function applyFilters(next: FilterValues): void {
  filterOpen.value = false
  router.replace({ path: '/people', query: writeQuery(next) })
}

function onChanged(card: UserCard): void {
  items.value = items.value.map((u) => (u.id === card.id ? card : u))
}
</script>

<template>
  <div class="people-page container">
    <header class="people-page__head">
      <SectionHeading :level="1" title="人物" eyebrow="進階找人">
        <template #actions>
          <PillButton size="sm" aria-haspopup="dialog" @click="filterOpen = true">
            <PhSlidersHorizontal :size="16" aria-hidden="true" />
            篩選<template v-if="activeCount > 0">・{{ activeCount }}</template>
          </PillButton>
        </template>
      </SectionHeading>
    </header>

    <BottomSheet :open="filterOpen" label="篩選條件" @close="filterOpen = false">
      <h2 class="people-page__sheet-title">篩選條件</h2>
      <PeopleFilters :values="values" @update:values="applyFilters" />
    </BottomSheet>

    <p v-if="!loading && !failed" class="people-page__meta" aria-live="polite">
      共 {{ total }} 位同學
    </p>

    <div v-if="loading" class="people-grid" aria-busy="true">
      <div v-for="n in SKELETON_COUNT" :key="n" class="people-grid__skeleton" aria-hidden="true" />
    </div>

    <EmptyState v-else-if="failed" emoji="load-failed" title="人物名單暫時載入不了">
      <template #action>
        <PillButton size="sm" @click="loadFirst">重試</PillButton>
      </template>
    </EmptyState>

    <EmptyState
      v-else-if="items.length === 0"
      emoji="no-results"
      title="找不到符合條件的同學"
      text="試著放寬條件，或清除篩選後再試一次"
    >
      <template v-if="activeCount > 0" #action>
        <PillButton size="sm" @click="applyFilters({})">清除條件</PillButton>
      </template>
    </EmptyState>

    <div v-else class="people-grid">
      <PersonCard v-for="user in items" :key="user.id" :user="user" @changed="onChanged" />
    </div>

    <div v-if="hasMore && !loading && !failed" class="people-page__more">
      <PillButton :loading="loadingMore" @click="loadMore">載入更多</PillButton>
    </div>
  </div>
</template>

<style scoped>
.people-page__head {
  padding-top: var(--sp-5);
  margin-bottom: var(--sp-4);
}

.people-page__sheet-title {
  margin: 0 0 var(--sp-4);
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
}

.people-page__meta {
  margin: 0 0 var(--sp-4);
  font-size: var(--fs-small);
  color: var(--muted);
}

/* 手機 2 欄、>=768 3 欄、>=1024 4 欄；單欄上限 240px（人物圖寬度上限） */
.people-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 240px));
  gap: var(--sp-5) var(--gap);
  justify-content: start;
}

@media (min-width: 768px) {
  .people-grid {
    grid-template-columns: repeat(3, minmax(0, 240px));
  }
}

@media (min-width: 1024px) {
  .people-grid {
    grid-template-columns: repeat(4, minmax(0, 240px));
  }
}

.people-grid__skeleton {
  aspect-ratio: 4 / 5;
  max-height: 300px;
  border-radius: var(--r-lg);
  background: var(--fill);
  animation: people-pulse 1.1s ease-in-out infinite alternate;
}

@keyframes people-pulse {
  from {
    opacity: 1;
  }

  to {
    opacity: 0.55;
  }
}

.people-page__more {
  display: flex;
  justify-content: center;
  margin: var(--sp-7) 0 var(--sp-4);
}
</style>
