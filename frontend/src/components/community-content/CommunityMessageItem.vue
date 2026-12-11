<script setup lang="ts">
import { computed } from 'vue'
import Avatar from '@/components/ui/Avatar.vue'
import { linkify } from '@/utils/linkify'
import { formatDateTime } from '@/utils/format'
import type { CommunityMessage } from '@/api/types'

const props = defineProps<{
  message: CommunityMessage
  mine: boolean
}>()

// linkify 會 escape 所有非 URL 文字，輸出可安全交給 v-html
const html = computed(() => linkify(props.message.body))
const time = computed(() => formatDateTime(props.message.created_at))
</script>

<template>
  <article class="chat-msg" :class="{ 'is-mine': mine }">
    <Avatar :src="message.sender.avatar_url" :name="message.sender.nickname" :size="36" />
    <div class="chat-body">
      <header class="chat-meta">
        <span class="chat-name">{{ mine ? '我' : message.sender.nickname }}</span>
        <time class="chat-time" :datetime="message.created_at">{{ time }}</time>
      </header>
      <p class="chat-text" v-html="html" />
    </div>
  </article>
</template>

<style scoped>
.chat-msg {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: var(--sp-2) 0;
}

.chat-body {
  min-width: 0;
  flex: 1;
}

.chat-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 4px;
}

.chat-name {
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.chat-msg.is-mine .chat-text {
  background: var(--mint-1);
}

.chat-msg.is-mine .chat-name {
  color: var(--accent-ink);
}

.chat-time {
  font-size: var(--fs-small);
  color: var(--muted);
}

.chat-text {
  margin: 0;
  display: inline-block;
  max-width: 100%;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-lg);
  background: var(--fill);
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--ink);
}

.chat-text :deep(a) {
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}
</style>
