<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { Comment } from '@/api/types'
import { fromNow } from '@/utils/format'
import Avatar from '@/components/ui/Avatar.vue'

withDefaults(
  defineProps<{
    comment: Comment
    isReply?: boolean
    canReply?: boolean
    canDelete?: boolean
    replyOpen?: boolean
  }>(),
  { isReply: false, canReply: false, canDelete: false, replyOpen: false },
)

defineEmits<{ reply: []; delete: [] }>()
</script>

<template>
  <article class="comment-item" :class="{ 'is-reply': isReply }">
    <div class="comment-item__head">
      <RouterLink :to="`/users/${comment.author.id}`" class="comment-item__author">
        <Avatar
          :src="comment.author.avatar_url"
          :name="comment.author.nickname"
          :size="isReply ? 28 : 36"
        />
        <span class="comment-item__name">{{ comment.author.nickname }}</span>
      </RouterLink>
      <time class="comment-item__time" :datetime="comment.created_at">
        {{ fromNow(comment.created_at) }}
      </time>
    </div>
    <p class="comment-item__body">{{ comment.body }}</p>
    <div v-if="canReply || canDelete" class="comment-item__actions">
      <button
        v-if="canReply"
        type="button"
        class="text-action"
        :aria-expanded="replyOpen ? 'true' : 'false'"
        @click="$emit('reply')"
      >
        回覆
      </button>
      <button
        v-if="canDelete"
        type="button"
        class="text-action is-danger"
        @click="$emit('delete')"
      >
        刪除
      </button>
    </div>
    <slot />
  </article>
</template>

<style scoped>
.comment-item {
  min-width: 0;
}

.comment-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px var(--sp-3);
}

.comment-item__author {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: 44px;
  color: var(--ink);
  text-decoration: none;
  min-width: 0;
}

.comment-item__name {
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
  overflow-wrap: anywhere;
}

.comment-item__time {
  color: var(--muted);
  font-size: var(--fs-xs);
}

/* 留言氣泡：--fill 底、--r-lg；回覆用較小的圓角 */
.comment-item__body {
  margin: 0;
  padding: var(--sp-3) var(--sp-4);
  border-radius: var(--r-lg);
  background: var(--fill);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--fs-body);
  line-height: var(--lh-tight);
  color: var(--ink);
}

.is-reply > .comment-item__body {
  border-radius: var(--r-md);
}

.comment-item__actions {
  display: flex;
  gap: var(--sp-2);
  margin-top: 2px;
}

.text-action {
  min-height: 44px;
  padding: 0 var(--sp-2);
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  -webkit-touch-callout: none;
  transition: background var(--dur-fast) var(--ease-out), transform var(--dur-press) var(--ease-out);
}

.text-action:active {
  transform: scale(0.97);
}

.text-action.is-danger {
  color: var(--danger);
}

.text-action:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .text-action:hover {
    background: var(--fill);
    color: var(--ink);
  }

  .text-action.is-danger:hover {
    color: var(--danger);
  }
}
</style>
