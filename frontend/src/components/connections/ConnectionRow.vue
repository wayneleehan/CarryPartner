<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Avatar from '@/components/ui/Avatar.vue'
import PillButton from '@/components/ui/PillButton.vue'
import { PURPOSE_LABELS } from '@/constants'
import type { Connection } from '@/api/types'
import { formatDateTime } from '@/utils/format'

const props = defineProps<{
  connection: Connection
}>()

const emit = defineEmits<{
  unlink: [connection: Connection]
}>()

const user = computed(() => props.connection.user)
const subline = computed(() => {
  const u = user.value
  return [u.school, u.department, u.grade].filter(Boolean).join('・')
})
const purposeLabel = computed(() => PURPOSE_LABELS[props.connection.purpose])
</script>

<template>
  <article class="conn-row">
    <RouterLink :to="{ name: 'user-profile', params: { id: user.id } }" class="conn-row__who">
      <Avatar :src="user.avatar_url" :name="user.nickname" :size="56" />
      <div class="conn-row__text">
        <h3 class="conn-row__name">{{ user.nickname }}</h3>
        <p v-if="subline" class="conn-row__meta">{{ subline }}</p>
        <p class="conn-row__meta">
          <span class="conn-row__purpose">{{ purposeLabel }}</span>
          <span>連結於 {{ formatDateTime(connection.created_at) }}</span>
        </p>
      </div>
    </RouterLink>

    <div class="conn-row__actions">
      <PillButton size="sm" variant="solid" :to="{ name: 'chat', params: { peerId: user.id } }">
        私訊
      </PillButton>
      <PillButton size="sm" variant="ghost" @click="emit('unlink', connection)">
        解除連結
      </PillButton>
    </div>
  </article>
</template>

<style scoped>
.conn-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3) var(--sp-4);
  min-height: 72px;
  padding: var(--sp-4);
}

.conn-row__who {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
  flex: 1 1 240px;
  color: inherit;
  text-decoration: none;
}

.conn-row__text {
  min-width: 0;
}

.conn-row__name {
  margin: 0;
  font-family: var(--font-sans);
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conn-row__meta {
  margin: var(--sp-1) 0 0;
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  color: var(--muted);
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-3);
}

.conn-row__purpose {
  color: var(--accent-ink);
  font-weight: var(--fw-medium);
}

.conn-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

@media (hover: hover) and (pointer: fine) {
  .conn-row__who:hover .conn-row__name {
    text-decoration: underline;
  }
}

@media (max-width: 479px) {
  .conn-row__actions {
    width: 100%;
    padding-left: calc(56px + var(--sp-3));
  }
}
</style>
