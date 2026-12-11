<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { listAnnouncements } from '@/api/communityContent'
import { ApiError } from '@/api/errors'
import type { Announcement } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import Avatar from '@/components/ui/Avatar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TagChip from '@/components/ui/TagChip.vue'
import { canViewContent } from '@/components/community/communityAccess'
import { TAG_CATEGORY_LABELS } from '@/constants'

const { community } = useCommunityContext()

const pinned = ref<Announcement[]>([])
const loading = ref(false)
const error = ref<string | null>(null)

// 私密社群非成員不能看公告，只顯示簡介
async function loadPinned(): Promise<void> {
  const c = community.value
  if (!c || !canViewContent(c)) {
    pinned.value = []
    return
  }
  loading.value = true
  error.value = null
  try {
    const all = await listAnnouncements(c.id)
    pinned.value = all.filter((a) => a.is_pinned).slice(0, 2)
  } catch (err) {
    error.value = err instanceof ApiError ? err.detail : '公告載入失敗'
  } finally {
    loading.value = false
  }
}

onMounted(() => void loadPinned())

// 社群 id 或可看內容狀態改變時重新載入（例如加入或被核准後，公告變成可見）
watch(
  () => (community.value ? `${community.value.id}:${canViewContent(community.value)}` : ''),
  () => void loadPinned(),
)
</script>

<template>
  <div v-if="community" class="about">
    <div class="about-grid">
      <section class="about-main">
        <h2 class="about-heading">簡介</h2>
        <p v-if="community.description" class="about-text">{{ community.description }}</p>
        <EmptyState v-else title="還沒有簡介" text="建立者尚未填寫社群簡介。" />

        <template v-if="community.goal_text">
          <h2 class="about-heading">社群目標</h2>
          <p class="about-text">{{ community.goal_text }}</p>
        </template>
      </section>

      <aside class="about-side">
        <section v-if="community.tags.length" class="about-block">
          <h2 class="about-label">關聯標籤</h2>
          <div class="about-tags">
            <TagChip
              v-for="tag in community.tags"
              :key="tag.id"
              :label="tag.name"
              :category="TAG_CATEGORY_LABELS[tag.category]"
              size="sm"
            />
          </div>
        </section>

        <section class="about-block">
          <h2 class="about-label">建立者</h2>
          <div class="about-creator">
            <Avatar :src="community.creator.avatar_url" :name="community.creator.nickname" :size="40" />
            <p class="about-creator-name">{{ community.creator.nickname }}</p>
          </div>
        </section>
      </aside>
    </div>

    <section class="about-pinned">
      <div class="about-pinned-head">
        <h2 class="about-heading">置頂公告</h2>
        <RouterLink
          v-if="canViewContent(community)"
          class="about-more"
          :to="{ name: 'community-announcements', params: { id: String(community.id) } }"
        >
          查看全部公告
        </RouterLink>
      </div>

      <div v-if="!canViewContent(community)" class="about-note">
        加入社群後才能查看公告。
      </div>
      <div v-else-if="loading" class="about-skeleton" aria-busy="true">
        <Skeleton shape="line" />
        <Skeleton shape="line" />
      </div>
      <p v-else-if="error" class="about-note">{{ error }}</p>
      <EmptyState v-else-if="pinned.length === 0" title="目前沒有置頂公告" />
      <ul v-else class="about-announcements">
        <li v-for="item in pinned" :key="item.id" class="about-announcement">
          <p class="about-ann-title">{{ item.title }}</p>
          <p class="about-ann-body">{{ item.body }}</p>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.about {
  display: flex;
  flex-direction: column;
  gap: var(--sp-7);
}

.about-grid {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 4fr);
  gap: var(--sp-6);
}

.about-main,
.about-side {
  display: flex;
  flex-direction: column;
  gap: 24px;
  min-width: 0;
}

.about-heading {
  font-family: var(--font-sans);
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.about-label {
  font-family: var(--font-sans);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  color: var(--muted);
}

.about-text {
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.about-block {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.about-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.about-creator {
  display: flex;
  align-items: center;
  gap: 12px;
}

.about-creator-name {
  font-weight: var(--fw-semibold);
}

.about-pinned {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.about-pinned-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.about-more {
  font-size: var(--fs-small);
  color: var(--accent-ink);
  text-decoration: underline;
}

.about-skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.about-note {
  color: var(--muted);
}

.about-announcements {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-3);
}

.about-announcement {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.about-ann-title {
  font-weight: var(--fw-semibold);
  overflow-wrap: anywhere;
}

.about-ann-body {
  color: var(--muted);
  font-size: var(--fs-small);
  line-height: var(--lh-body);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

@media (max-width: 767px) {
  .about-grid,
  .about-announcements {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
