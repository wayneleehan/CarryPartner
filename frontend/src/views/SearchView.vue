<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { searchAll } from '@/api/discover'
import type { CommunitySummary, PostSummary, SearchResults, UserCard } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS, POST_CATEGORY_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import SearchResultRow from '@/components/explore/SearchResultRow.vue'
import SearchResultSection from '@/components/explore/SearchResultSection.vue'
import { clampText, firstString, toErrorText } from '@/components/explore/helpers'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'

// 每類最多 3 筆（列式預覽），其餘用「查看全部」進各自的列表頁
const PREVIEW_LIMIT = 3

const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const queryText = computed(() => clampText(firstString(route.query.q)))

// 離開搜尋頁的轉場期間 route 已是別頁，q 可能已被改寫；只在本頁路由時同步草稿與查詢
const inSearch = (): boolean => route.name === 'search'

const draft = ref('')
watch(() => [route.name, queryText.value] as const, () => {
  if (!inSearch()) return
  draft.value = queryText.value
}, { immediate: true })

const results = ref<SearchResults | null>(null)
const loading = ref(false)
const failed = ref(false)
let seq = 0

async function load(): Promise<void> {
  const q = queryText.value
  const id = ++seq
  if (!q) {
    results.value = null
    loading.value = false
    failed.value = false
    return
  }
  loading.value = true
  failed.value = false
  try {
    // 一次取回各類結果（type=all），分頁籤只切換顯示，各類的 total 才會正確
    const data = await searchAll({ q, type: 'all', limit: PREVIEW_LIMIT })
    if (id !== seq) return
    results.value = data
  } catch (err) {
    if (id !== seq) return
    results.value = null
    failed.value = true
    toast.push({ text: toErrorText(err), kind: 'error' })
  } finally {
    if (id === seq) loading.value = false
  }
}

watch(() => [route.name, queryText.value] as const, () => {
  if (!inSearch()) return
  void load()
}, { immediate: true })

const totalAll = computed(() => {
  const r = results.value
  return r ? r.people_total + r.posts_total + r.communities_total : 0
})

const people = computed<UserCard[]>(() => results.value?.people.slice(0, PREVIEW_LIMIT) ?? [])
const posts = computed<PostSummary[]>(() => results.value?.posts.slice(0, PREVIEW_LIMIT) ?? [])
const communities = computed<CommunitySummary[]>(
  () => results.value?.communities.slice(0, PREVIEW_LIMIT) ?? [],
)

function personMeta(user: UserCard): string {
  return [user.school, user.department, user.grade].filter(Boolean).join('・')
}

function submit(): void {
  const q = clampText(draft.value)
  if (!q) return
  router.push({ path: '/search', query: { q } })
}
</script>

<template>
  <div class="search-page container">
    <header class="search-page__head">
      <SectionHeading :level="1" title="搜尋" />
      <SearchInput v-model="draft" placeholder="搜尋人物、貼文或社群" @submit="submit" />
    </header>

    <EmptyState
      v-if="!queryText"
      emoji="no-results"
      title="輸入關鍵字開始搜尋"
      text="可以搜課程、技能、興趣或需求，例如「Python」「日文」「攝影」"
    >
      <template #action>
        <PillButton to="/match" size="sm">回配對</PillButton>
      </template>
    </EmptyState>

    <template v-else>
      <div v-if="loading" class="search-page__skeleton" aria-busy="true">
        <div v-for="n in 3" :key="n" class="search-page__skeleton-row" aria-hidden="true" />
      </div>

      <EmptyState v-else-if="failed" emoji="load-failed" title="搜尋暫時無法完成">
        <template #action>
          <PillButton size="sm" @click="load">重試</PillButton>
        </template>
      </EmptyState>

      <EmptyState
        v-else-if="results && totalAll === 0"
        emoji="no-results"
        :title="`找不到符合「${queryText}」的結果`"
        text="試試課程、技能或興趣的關鍵字，或到配對頁看看推薦的同學"
      >
        <template #action>
          <PillButton to="/match" size="sm">回配對</PillButton>
        </template>
      </EmptyState>

      <div v-else-if="results" class="search-page__groups" aria-live="polite">
        <SearchResultSection
          title="人物"
          :total="results.people_total"
          :shown="people.length"
          :more-to="{ path: '/people', query: { q: queryText } }"
          empty-title="沒有符合的人物"
        >
          <SearchResultRow
            v-for="user in people"
            :key="user.id"
            :to="`/users/${user.id}`"
            :title="user.nickname"
            :meta="personMeta(user)"
            :detail="user.match?.reasons[0]"
            :image="user.avatar_url"
            shape="circle"
          />
        </SearchResultSection>

        <SearchResultSection
          title="貼文"
          :total="results.posts_total"
          :shown="posts.length"
          :more-to="{ path: '/forum', query: { q: queryText } }"
          empty-title="沒有符合的貼文"
        >
          <SearchResultRow
            v-for="post in posts"
            :key="post.id"
            :to="`/forum/${post.id}`"
            :title="post.title"
            :meta="`${post.author.nickname}・${POST_CATEGORY_LABELS[post.category]}`"
            :detail="post.excerpt"
            :image="post.image_url"
          />
        </SearchResultSection>

        <SearchResultSection
          title="社群"
          :total="results.communities_total"
          :shown="communities.length"
          :more-to="{ path: '/communities', query: { q: queryText } }"
          empty-title="沒有符合的社群"
        >
          <SearchResultRow
            v-for="community in communities"
            :key="community.id"
            :to="`/communities/${community.id}`"
            :title="community.name"
            :meta="`${COMMUNITY_CATEGORY_LABELS[community.category]}・${community.member_count} 位成員`"
            :detail="community.excerpt"
            :image="community.avatar_url"
          />
        </SearchResultSection>
      </div>
    </template>
  </div>
</template>

<style scoped>
.search-page__head {
  display: grid;
  gap: var(--sp-4);
  padding-top: var(--sp-5);
  margin-bottom: var(--sp-5);
}

.search-page__skeleton {
  display: grid;
  gap: var(--sp-2);
}

.search-page__skeleton-row {
  height: 72px;
  border-radius: var(--r-lg);
  background: var(--fill);
  animation: search-pulse 1.1s ease-in-out infinite alternate;
}

@keyframes search-pulse {
  from {
    opacity: 1;
  }

  to {
    opacity: 0.55;
  }
}
</style>
