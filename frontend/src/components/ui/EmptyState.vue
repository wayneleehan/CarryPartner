<script setup lang="ts">
import Emoji from './Emoji.vue'
import type { EmojiName } from './emoji'

defineProps<{
  title: string
  text?: string
  /** 64px emoji 置於淡薄荷有機圓形內（見 redesign §8.3） */
  emoji?: EmojiName
}>()
</script>

<template>
  <div class="empty-state">
    <span v-if="emoji" class="empty-blob" aria-hidden="true"><Emoji :name="emoji" :size="64" /></span>
    <p class="empty-title">{{ title }}</p>
    <p v-if="text" class="empty-text">{{ text }}</p>
    <div v-if="$slots.action" class="empty-action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding-block: var(--sp-8);
  text-align: center;
}

.empty-blob {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 112px;
  height: 112px;
  margin-bottom: 4px;
  border-radius: 50% 45% 55% 50%;
  background: var(--accent-soft);
}

.empty-title {
  font-family: var(--font-serif);
  color: var(--ink);
  font-size: var(--fs-h2);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
}

.empty-text {
  max-width: 32ch;
  color: var(--muted);
  font-size: var(--fs-body);
}

.empty-action {
  margin-top: 4px;
}
</style>
