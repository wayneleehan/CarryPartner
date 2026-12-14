<script setup lang="ts">
import { computed } from 'vue'
import { PhChatCircle, PhHeart } from '@phosphor-icons/vue'
import { RouterLink } from 'vue-router'
import type { PostSummary } from '@/api/types'
import { POST_CATEGORY_LABELS, RECRUIT_STATUS_LABELS } from '@/constants'
import { assetUrl } from '@/utils/asset'
import { fromNow } from '@/utils/format'
import Avatar from '@/components/ui/Avatar.vue'
import Emoji from '@/components/ui/Emoji.vue'
import { POST_CATEGORY_EMOJI } from '@/components/forum/categories'

// 貼文卡（redesign-v2 §3.3）：左文右 72×72 縮圖；無圖時不留空位。
// 分層：分類（底色＋小 chip）→ 標題 → 摘要 → 底列（左作者；右讚、留言 icon 與時間）。
const props = defineProps<{ post: PostSummary }>()

const image = computed(() => assetUrl(props.post.image_url))
const recruitLabel = computed(() =>
  props.post.category === 'recruit' && props.post.recruit_status
    ? RECRUIT_STATUS_LABELS[props.post.recruit_status]
    : null,
)
</script>

<template>
  <RouterLink :to="`/forum/${post.id}`" class="post-tile" :class="`is-${post.category}`">
    <span class="pt-body">
      <span class="pt-main">
        <span class="pt-chips">
          <span class="pt-cat">
            <Emoji :name="POST_CATEGORY_EMOJI[post.category]" :size="14" />
            {{ POST_CATEGORY_LABELS[post.category] }}
          </span>
          <span v-if="recruitLabel" class="pt-status">{{ recruitLabel }}</span>
        </span>
        <span class="pt-title">{{ post.title }}</span>
        <span v-if="post.excerpt" class="pt-excerpt">{{ post.excerpt }}</span>
      </span>
      <span v-if="image" class="pt-thumb">
        <img :src="image" alt="" class="pt-img" width="72" height="72" loading="lazy" decoding="async" />
      </span>
    </span>
    <span class="pt-meta">
      <span class="pt-author">
        <Avatar :src="post.author.avatar_url" :name="post.author.nickname" :size="22" />
        <span class="pt-author__name">{{ post.author.nickname }}</span>
      </span>
      <span class="pt-stats">
        <span class="pt-stat">
          <PhHeart :size="15" aria-hidden="true" />{{ post.like_count }}<span class="visually-hidden">個讚</span>
        </span>
        <span class="pt-stat">
          <PhChatCircle :size="15" aria-hidden="true" />{{ post.comment_count }}<span class="visually-hidden">則留言</span>
        </span>
        <span class="pt-time">{{ fromNow(post.created_at) }}</span>
      </span>
    </span>
  </RouterLink>
</template>

<style scoped>
.post-tile {
  --tile-bg: var(--surface);
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  height: 100%;
  min-width: 0;
  padding: var(--sp-4);
  background: var(--tile-bg);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  color: var(--ink);
  text-decoration: none;
  transition:
    transform var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.post-tile.is-course { --tile-bg: var(--cat-course); }
.post-tile.is-language { --tile-bg: var(--cat-language); }
.post-tile.is-interest { --tile-bg: var(--cat-interest); }
.post-tile.is-recruit { --tile-bg: var(--cat-recruit); }

.post-tile:active {
  transform: scale(0.99);
}

.pt-body {
  display: flex;
  flex: 1 1 auto;
  align-items: flex-start;
  gap: var(--sp-3);
  min-width: 0;
}

.pt-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.pt-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.pt-cat,
.pt-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px 0 6px;
  border-radius: var(--r-pill);
  background: color-mix(in srgb, var(--surface) 75%, transparent);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  color: var(--ink-2);
}

.pt-status {
  padding: 0 8px;
  background: var(--sand-1);
  color: var(--ink);
}

.pt-title,
.pt-excerpt {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.pt-title {
  -webkit-line-clamp: 2;
  font-size: 17px;
  font-weight: var(--fw-semibold);
  line-height: var(--lh-tight);
}

.pt-excerpt {
  -webkit-line-clamp: 2;
  font-size: var(--fs-small);
  line-height: 1.5;
  color: var(--muted);
}

/* 底列：左作者、右數據與時間（時間在最右下） */
.pt-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  min-width: 0;
  font-size: var(--fs-xs);
  color: var(--muted);
}

.pt-author {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pt-author__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pt-stats {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
}

.pt-stat {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-variant-numeric: tabular-nums;
}

.pt-time {
  white-space: nowrap;
}

.pt-thumb {
  flex: none;
  width: 72px;
  height: 72px;
  overflow: hidden;
  border-radius: var(--r-md);
  background: var(--fill);
}

.pt-img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--dur-base) var(--ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .post-tile:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-2);
  }

  .post-tile:hover .pt-img {
    transform: scale(1.03);
  }
}
</style>
