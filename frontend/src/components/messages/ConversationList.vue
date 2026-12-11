<script setup lang="ts">
import { RouterLink } from 'vue-router'
import type { Conversation } from '@/api/types'
import { fromNow } from '@/utils/format'
import Avatar from '@/components/ui/Avatar.vue'
import Emoji from '@/components/ui/Emoji.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

defineProps<{
  items: Conversation[]
  activePeerId: number | null
  selfId: number
  loading: boolean
  error: boolean
}>()

defineEmits<{ retry: [] }>()
</script>

<template>
  <section class="conv" aria-label="最近聊天">
    <div v-if="loading && items.length === 0" class="conv__skeletons" aria-hidden="true">
      <div v-for="n in 4" :key="n" class="conv__skeleton">
        <Skeleton shape="avatar" />
        <div class="conv__skeleton-lines">
          <Skeleton shape="line" />
          <Skeleton shape="line" />
        </div>
      </div>
    </div>

    <EmptyState v-else-if="error && items.length === 0" title="私訊列表載入失敗">
      <template #action>
        <PillButton size="sm" @click="$emit('retry')">重試</PillButton>
      </template>
    </EmptyState>

    <div v-else-if="items.length === 0" class="conv__empty">
      <span class="conv__blob" aria-hidden="true"><Emoji name="no-messages" :size="44" /></span>
      <p class="conv__empty-title">還沒有私訊</p>
      <p class="conv__empty-text">與連結的同學開始聊天吧</p>
      <PillButton size="sm" :to="{ name: 'connections' }">前往我的連結</PillButton>
    </div>

    <ul v-else class="conv__list">
      <li v-for="c in items" :key="c.peer.id">
        <RouterLink
          class="conv__row"
          :class="{ 'is-active': c.peer.id === activePeerId }"
          :to="{ name: 'chat', params: { peerId: c.peer.id } }"
          :aria-current="c.peer.id === activePeerId ? 'page' : undefined"
        >
          <Avatar :src="c.peer.avatar_url" :name="c.peer.nickname" :size="48" />
          <span class="conv__body">
            <span class="conv__top">
              <span class="conv__name">{{ c.peer.nickname }}</span>
              <span class="conv__time">{{ fromNow(c.last_message.created_at) }}</span>
            </span>
            <span class="conv__preview">
              <span v-if="c.last_message.sender_id === selfId">你：</span>{{ c.last_message.body }}
            </span>
          </span>
          <span
            v-if="c.unread_count > 0"
            class="conv__unread"
            :aria-label="`${c.unread_count} 則未讀`"
          >{{ c.unread_count > 99 ? '99+' : c.unread_count }}</span>
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.conv {
  min-height: 0;
}

.conv__skeletons {
  display: grid;
  gap: var(--sp-4);
  padding: var(--sp-4) 0;
}

.conv__skeleton {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  padding-inline: var(--sp-4);
}

.conv__skeleton-lines {
  display: grid;
  gap: var(--sp-2);
  flex: 1;
  min-width: 0;
}

.conv__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-8) var(--sp-4);
  text-align: center;
}

.conv__blob {
  display: grid;
  place-items: center;
  width: 88px;
  height: 88px;
  margin-bottom: var(--sp-2);
  border-radius: var(--r-pill);
  background: var(--mint-1);
}

.conv__empty-title {
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.conv__empty-text {
  margin-bottom: var(--sp-2);
  font-size: var(--fs-small);
  color: var(--muted);
}

.conv__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.conv__row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 72px;
  padding: var(--sp-3) var(--sp-4);
  color: var(--ink);
  text-decoration: none;
  border-radius: var(--r-md);
  transition: background-color var(--dur-fast) var(--ease-out);
}

.conv__row:active {
  background: var(--fill);
}

@media (hover: hover) and (pointer: fine) {
  .conv__row:hover {
    background: var(--fill);
  }
}

.conv__row.is-active {
  background: var(--mint-1);
  box-shadow: inset 0 0 0 1.5px var(--ink);
}

.conv__row:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}

.conv__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.conv__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-2);
  min-width: 0;
}

.conv__name {
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.conv__time {
  flex-shrink: 0;
  font-size: var(--fs-xs);
  color: var(--muted);
}

.conv__preview {
  font-size: var(--fs-small);
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv__unread {
  flex-shrink: 0;
  min-width: 20px;
  height: 20px;
  padding-inline: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--r-pill);
  background: var(--unread);
  color: var(--surface);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  line-height: 1;
}
</style>
