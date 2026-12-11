<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import type { PostSummary } from '@/api/types'
import { POST_CATEGORY_LABELS, RECRUIT_STATUS_LABELS } from '@/constants'
import { assetUrl } from '@/utils/asset'
import { fromNow } from '@/utils/format'
import Avatar from '@/components/ui/Avatar.vue'
import Emoji from '@/components/ui/Emoji.vue'
import { POST_CATEGORY_EMOJI } from '@/components/forum/categories'

// 貼文卡（redesign-v2 §3.3）：左文右 72×72 縮圖；無圖時不留空位。
const props = defineProps<{ post: PostSummary }>()

const image = computed(() => assetUrl(props.post.image_url))
const recruitLabel = computed(() =>
  props.post.category === 'recruit' && props.post.recruit_status
    ? RECRUIT_STATUS_LABELS[props.post.recruit_status]
    : null,
)
</script>

<template>
  <RouterLink :to="`/forum/${post.id}`" class="post-tile">
    <span class="pt-main">
      <span class="pt-chips">
        <span class="pt-cat">
          <Emoji :name="POST_CATEGORY_EMOJI[post.category]" :size="16" />
          {{ POST_CATEGORY_LABELS[post.category] }}
        </span>
        <span v-if="recruitLabel" class="pt-status">{{ recruitLabel }}</span>
      </span>
      <span class="pt-title">{{ post.title }}</span>
      <span v-if="post.excerpt" class="pt-excerpt">{{ post.excerpt }}</span>
      <span class="pt-meta">
        <Avatar :src="post.author.avatar_url" :name="post.author.nickname" :size="24" />
        <span class="pt-meta__text">
          {{ post.author.nickname }}・{{ fromNow(post.created_at) }}・{{ post.like_count }} 讚・{{ post.comment_count }} 留言
        </span>
      </span>
    </span>
    <span v-if="image" class="pt-thumb">
      <img :src="image" alt="" class="pt-img" width="72" height="72" loading="lazy" decoding="async" />
    </span>
  </RouterLink>
</template>

<style scoped>
.post-tile {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-3);
  min-width: 0;
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  color: var(--ink);
  text-decoration: none;
  transition:
    transform var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
}

.post-tile:active {
  transform: scale(0.99);
}

.pt-main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
}

.pt-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
}

.pt-cat,
.pt-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 10px 0 6px;
  border-radius: var(--r-pill);
  background: var(--fill);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
}

.pt-status {
  padding: 0 10px;
  background: var(--sand-1);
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
  font-size: 16px;
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
}

.pt-excerpt {
  -webkit-line-clamp: 2;
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  color: var(--ink-2);
}

.pt-meta {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
  font-size: var(--fs-xs);
  color: var(--muted);
}

.pt-meta__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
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
