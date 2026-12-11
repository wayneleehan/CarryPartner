<script setup lang="ts">
import { PhPushPin } from '@phosphor-icons/vue'
import { computed } from 'vue'
import PillButton from '@/components/ui/PillButton.vue'
import { linkify } from '@/utils/linkify'
import { fromNow } from '@/utils/format'
import type { Announcement } from '@/api/types'

const props = defineProps<{
  announcement: Announcement
  canManage: boolean
}>()

const emit = defineEmits<{
  edit: [announcement: Announcement]
  togglePin: [announcement: Announcement]
  delete: [announcement: Announcement]
}>()

// linkify 會 escape 非 URL 文字，輸出可安全交給 v-html
const bodyHtml = computed(() => linkify(props.announcement.body))
const posted = computed(() => fromNow(props.announcement.created_at))
</script>

<template>
  <article class="announcement" :class="{ 'is-pinned': announcement.is_pinned }">
    <header class="announcement__head">
      <div class="announcement__title-row">
        <span v-if="announcement.is_pinned" class="announcement__pin"><PhPushPin :size="12" weight="fill" aria-hidden="true" />置頂</span>
        <h3 class="announcement__title">{{ announcement.title }}</h3>
      </div>
      <p class="announcement__meta">
        {{ announcement.author.nickname }}・{{ posted }}
        <span v-if="announcement.updated_at !== announcement.created_at">（已編輯）</span>
      </p>
    </header>

    <p class="announcement__body" v-html="bodyHtml" />

    <div v-if="canManage" class="announcement__actions">
      <PillButton variant="ghost" size="sm" @click="emit('edit', announcement)">編輯</PillButton>
      <PillButton variant="ghost" size="sm" @click="emit('togglePin', announcement)">
        {{ announcement.is_pinned ? '取消置頂' : '置頂' }}
      </PillButton>
      <PillButton variant="ghost" size="sm" @click="emit('delete', announcement)">刪除</PillButton>
    </div>
  </article>
</template>

<style scoped>
/* .card 規格：surface、r-lg、1px line、padding 16 */
.announcement {
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

/* 置頂：標籤 pill（mint-1 底＋ink 字＋圖示）與卡片邊框加深，不只靠顏色 */
.announcement.is-pinned {
  border-color: var(--line-strong);
}

.announcement__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.announcement__pin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px var(--sp-3);
  border-radius: var(--r-pill);
  background: var(--mint-1);
  color: var(--ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  line-height: 1.4;
}

.announcement__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.announcement__meta {
  margin: 6px 0 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.announcement__body {
  margin: 12px 0 0;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: var(--ink);
}

.announcement__body :deep(a) {
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.announcement__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
</style>
