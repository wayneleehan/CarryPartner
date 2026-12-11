<script setup lang="ts">
import { computed } from 'vue'
import PillButton from '@/components/ui/PillButton.vue'
import AvatarStack from '@/components/ui/AvatarStack.vue'
import Avatar from '@/components/ui/Avatar.vue'
import type { CommunityDetail } from '@/api/types'
import { COMMUNITY_CATEGORY_LABELS } from '@/constants'

/**
 * 加入狀態由社群頁（CommunityView）依 my_role、visibility、my_request_status 等算出後傳入。
 * - join：公開社群可直接加入；request：私密社群申請加入；invited：有待接受邀請
 * - pending：已送出申請審核中；member：已加入（可退出）；owner：建立者（不可退出）；full：已額滿
 */
export type JoinState = 'join' | 'request' | 'pending' | 'invited' | 'member' | 'owner' | 'full'

const props = defineProps<{
  community: CommunityDetail
  joinState: JoinState
  busy: boolean
  inviteHint: boolean
}>()

const emit = defineEmits<{
  join: []
  leave: []
}>()

const visibilityLabel = computed(() => (props.community.visibility === 'public' ? '公開' : '私密'))
const meta = computed(
  () =>
    `${COMMUNITY_CATEGORY_LABELS[props.community.category]}・${props.community.member_count}/${props.community.max_members} 位成員・${visibilityLabel.value}`,
)

const actionLabel = computed(() => {
  switch (props.joinState) {
    case 'join':
      return '加入社群'
    case 'request':
      return '申請加入'
    case 'pending':
      return '審核中'
    case 'invited':
      return '接受邀請'
    case 'member':
    case 'owner':
      return '已加入'
    case 'full':
      return '已額滿'
  }
})

const actionVariant = computed(() =>
  props.joinState === 'join' || props.joinState === 'request' || props.joinState === 'invited'
    ? 'solid'
    : 'outline',
)

const actionDisabled = computed(
  () => props.joinState === 'pending' || props.joinState === 'owner' || props.joinState === 'full',
)

function onAction(): void {
  if (props.joinState === 'member') {
    emit('leave')
    return
  }
  emit('join')
}
</script>

<template>
  <header class="ch">
    <Avatar class="ch-avatar" :src="community.avatar_url" :name="community.name" :size="96" />

    <div class="ch-info">
      <p class="ch-meta">{{ meta }}</p>
      <h1 class="ch-name">{{ community.name }}</h1>
      <div v-if="community.member_preview.length" class="ch-members">
        <AvatarStack
          :users="community.member_preview"
          :total="community.member_count"
          :size="32"
        />
      </div>
      <p v-if="inviteHint" class="ch-hint">你收到邀請連結，加入後即可查看社群內容。</p>
    </div>

    <div class="ch-actions">
      <PillButton
        class="ch-action"
        :variant="actionVariant"
        size="md"
        :disabled="actionDisabled || busy"
        :loading="busy"
        :aria-label="joinState === 'member' ? '退出社群' : undefined"
        @click="onAction"
      >
        <span v-if="joinState === 'member'" class="ch-joined">
          <span class="ch-joined-idle">已加入</span>
          <span class="ch-joined-leave" aria-hidden="true">退出社群</span>
        </span>
        <template v-else>{{ actionLabel }}</template>
      </PillButton>
    </div>
  </header>
</template>

<style scoped>
/* 頭像 96 圓 + 資訊 + 動作；手機動作鈕滿寬 */
.ch {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  gap: var(--sp-5);
  align-items: center;
  padding-top: var(--sp-4);
  padding-bottom: var(--sp-5);
}

.ch-avatar {
  flex: none;
}

.ch-info {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  min-width: 0;
}

.ch-meta {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.ch-name {
  margin: 0;
  font-size: var(--fs-h1);
  line-height: var(--lh-heading);
  overflow-wrap: anywhere;
}

.ch-members {
  min-height: 32px;
}

.ch-hint {
  margin: 0;
  color: var(--accent-ink);
  font-size: var(--fs-small);
}

.ch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
}

/* 已加入：hover／鍵盤聚焦時切換為「退出社群」，兩段文字疊在同一格避免寬度跳動 */
.ch-joined {
  display: inline-grid;
}

.ch-joined > span {
  grid-area: 1 / 1;
  transition: opacity var(--dur-fast) var(--ease-out);
}

.ch-joined-leave {
  opacity: 0;
}

@media (hover: hover) and (pointer: fine) {
  .ch-action:hover .ch-joined-idle {
    opacity: 0;
  }

  .ch-action:hover .ch-joined-leave {
    opacity: 1;
  }
}

.ch-action:focus-visible .ch-joined-idle {
  opacity: 0;
}

.ch-action:focus-visible .ch-joined-leave {
  opacity: 1;
}

@media (max-width: 767px) {
  .ch {
    grid-template-columns: 96px minmax(0, 1fr);
    align-items: start;
  }

  .ch-actions {
    grid-column: 1 / -1;
  }

  .ch-action {
    width: 100%;
  }
}
</style>
