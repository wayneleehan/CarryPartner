<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import Avatar from '@/components/ui/Avatar.vue'
import PillButton from '@/components/ui/PillButton.vue'
import { PURPOSE_LABELS } from '@/constants'
import type { Invitation, UserSummary } from '@/api/types'
import { fromNow } from '@/utils/format'

const props = defineProps<{
  invitation: Invitation
  /** received：我是接收方（接受／拒絕）；sent：我是寄件方（取消） */
  mode: 'received' | 'sent'
  busy?: boolean
}>()

const emit = defineEmits<{
  accept: [invitation: Invitation]
  decline: [invitation: Invitation]
  cancel: [invitation: Invitation]
}>()

// 對方：收到的邀請看寄件者，送出的邀請看收件者
const other = computed<UserSummary>(() =>
  props.mode === 'received' ? props.invitation.sender : props.invitation.receiver,
)
const subline = computed(() => {
  const u = other.value
  return [u.school, u.department, u.grade].filter(Boolean).join('・')
})
const purposeLabel = computed(() => PURPOSE_LABELS[props.invitation.purpose])
const sentAgo = computed(() => fromNow(props.invitation.created_at))
</script>

<template>
  <article class="inv-row" :class="{ 'is-busy': busy }" :aria-busy="busy || undefined">
    <RouterLink :to="{ name: 'user-profile', params: { id: other.id } }" class="inv-row__who">
      <Avatar :src="other.avatar_url" :name="other.nickname" :size="56" />
      <div class="inv-row__text">
        <h3 class="inv-row__name">{{ other.nickname }}</h3>
        <p v-if="subline" class="inv-row__meta">{{ subline }}</p>
      </div>
    </RouterLink>

    <div class="inv-row__body">
      <p class="inv-row__meta">
        <span class="inv-row__purpose">{{ purposeLabel }}</span>
        <span>{{ mode === 'received' ? '收到' : '送出' }}於 {{ sentAgo }}</span>
      </p>
      <blockquote v-if="invitation.message" class="inv-row__message">{{ invitation.message }}</blockquote>
    </div>

    <div class="inv-row__actions">
      <template v-if="mode === 'received'">
        <PillButton size="sm" variant="solid" :loading="busy" @click="emit('accept', invitation)">
          接受
        </PillButton>
        <PillButton size="sm" variant="ghost" :disabled="busy" @click="emit('decline', invitation)">
          拒絕
        </PillButton>
      </template>
      <template v-else>
        <PillButton size="sm" variant="ghost" :disabled="busy" @click="emit('cancel', invitation)">
          取消邀請
        </PillButton>
      </template>
    </div>
  </article>
</template>

<style scoped>
.inv-row {
  display: grid;
  gap: var(--sp-3);
  min-height: 72px;
  padding: var(--sp-4);
  transition: opacity var(--dur-base) var(--ease-out);
}

.inv-row.is-busy {
  opacity: 0.6;
}

.inv-row__who {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.inv-row__text {
  min-width: 0;
}

.inv-row__name {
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

@media (hover: hover) and (pointer: fine) {
  .inv-row__who:hover .inv-row__name {
    text-decoration: underline;
  }
}

.inv-row__body {
  display: grid;
  gap: var(--sp-2);
  padding-left: calc(56px + var(--sp-3));
}

.inv-row__meta {
  margin: var(--sp-1) 0 0;
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  color: var(--muted);
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-3);
}

.inv-row__body .inv-row__meta {
  margin: 0;
}

.inv-row__purpose {
  color: var(--accent-ink);
  font-weight: var(--fw-medium);
}

.inv-row__message {
  margin: 0;
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-md);
  background: var(--fill);
  font-size: var(--fs-small);
  line-height: var(--lh-body);
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.inv-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  padding-left: calc(56px + var(--sp-3));
}

@media (max-width: 479px) {
  .inv-row__body,
  .inv-row__actions {
    padding-left: 0;
  }
}
</style>
