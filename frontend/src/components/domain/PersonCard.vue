<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { PhBookmarkSimple } from '@phosphor-icons/vue'
import { saveUser, unsaveUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { Invitation, UserCard } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import { assetUrl } from '@/utils/asset'
import CoverPlaceholder from '@/components/ui/CoverPlaceholder.vue'
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TagChip from '@/components/ui/TagChip.vue'
import InviteDialog from './InviteDialog.vue'

// 網格卡片只放 2 個 chip（會的優先），其餘以「+N」表示
const TAG_LIMIT = 2

const props = withDefaults(
  defineProps<{
    user: UserCard
    showReason?: boolean
  }>(),
  { showReason: true },
)

const emit = defineEmits<{
  changed: [user: UserCard]
}>()

const toast = useToastStore()

// 本地副本：收藏與邀請會就地更新狀態，並 emit changed 讓父層同步
const card = ref<UserCard>({ ...props.user })
watch(
  () => props.user,
  (next) => {
    card.value = { ...next }
  },
)

const allTags = computed(() => [
  ...card.value.have_tags.map((tag) => ({ tag, kind: 'have' as const })),
  ...card.value.want_tags.map((tag) => ({ tag, kind: 'want' as const })),
])
const tagsShown = computed(() => allTags.value.slice(0, TAG_LIMIT))
const tagsMore = computed(() => Math.max(0, allTags.value.length - TAG_LIMIT))

const photo = computed(() => assetUrl(card.value.avatar_url))
const photoFailed = ref(false)
watch(photo, () => {
  photoFailed.value = false
})

const meta = computed(() =>
  [card.value.school, card.value.department, card.value.grade].filter(Boolean).join('・'),
)

const reason = computed<string | null>(() =>
  props.showReason ? (card.value.match?.reasons[0] ?? null) : null,
)
const showTwoWayMarker = computed(() => props.showReason && Boolean(card.value.match?.two_way))

const isSelf = computed(() => card.value.connection_status === 'self')

function update(next: Partial<UserCard>): void {
  card.value = { ...card.value, ...next }
  emit('changed', card.value)
}

const saving = ref(false)

async function toggleSave(): Promise<void> {
  if (saving.value) return
  const next = !card.value.is_saved
  const id = card.value.id
  saving.value = true
  update({ is_saved: next })
  try {
    if (next) await saveUser(id)
    else await unsaveUser(id)
  } catch (e: unknown) {
    update({ is_saved: !next })
    const fallback = next ? '收藏失敗，請稍後再試' : '取消收藏失敗，請稍後再試'
    toast.push({ text: e instanceof ApiError ? e.detail : fallback, kind: 'error' })
  } finally {
    saving.value = false
  }
}

const inviteOpen = ref(false)

function onSent(_invitation: Invitation): void {
  inviteOpen.value = false
  update({ connection_status: 'pending_sent' })
  toast.push({ text: '已送出交流邀請', kind: 'success' })
}

// 對方已先邀請我：卡片改為「回覆邀請」，對話框保留提示與連結
function onReversePending(): void {
  update({ connection_status: 'pending_received' })
}
</script>

<template>
  <article class="person-card">
    <div class="person-card__media">
      <img
        v-if="photo && !photoFailed"
        :src="photo"
        alt=""
        width="400"
        height="500"
        loading="lazy"
        decoding="async"
        draggable="false"
        @error="photoFailed = true"
      />
      <CoverPlaceholder v-else :text="card.nickname" :seed="card.nickname" />
      <span v-if="showTwoWayMarker" class="person-card__two-way">
        <Emoji name="mutual" :size="14" />雙向互補
      </span>
    </div>

    <button
      v-if="!isSelf"
      type="button"
      class="person-card__save"
      :class="{ 'is-saved': card.is_saved }"
      :aria-label="card.is_saved ? '取消收藏' : '收藏'"
      :aria-pressed="card.is_saved ? 'true' : 'false'"
      @click="toggleSave"
    >
      <PhBookmarkSimple :size="18" :weight="card.is_saved ? 'fill' : 'regular'" aria-hidden="true" />
    </button>

    <div class="person-card__body">
      <p class="person-card__name">
        <RouterLink :to="`/users/${card.id}`" class="person-card__link">{{ card.nickname }}</RouterLink>
      </p>
      <p v-if="meta" class="person-card__meta">{{ meta }}</p>
      <p v-if="reason" class="person-card__reason">{{ reason }}</p>
      <div v-if="tagsShown.length" class="person-card__tags">
        <TagChip
          v-for="item in tagsShown"
          :key="`${item.kind}-${item.tag.id}`"
          :label="item.tag.name"
          :kind="item.kind"
          size="sm"
        />
        <span v-if="tagsMore > 0" class="person-card__more">+{{ tagsMore }}</span>
      </div>
    </div>

    <div v-if="!isSelf" class="person-card__action">
      <PillButton
        v-if="card.connection_status === 'connected'"
        size="sm"
        :to="`/messages/${card.id}`"
      >
        私訊
      </PillButton>
      <PillButton v-else-if="card.connection_status === 'pending_sent'" size="sm" disabled>
        已邀請
      </PillButton>
      <PillButton
        v-else-if="card.connection_status === 'pending_received'"
        size="sm"
        to="/connections?tab=received"
      >
        回覆邀請
      </PillButton>
      <PillButton v-else variant="solid" size="sm" @click="inviteOpen = true">邀請</PillButton>
    </div>

    <InviteDialog
      v-if="!isSelf"
      :open="inviteOpen"
      :receiver="card"
      @close="inviteOpen = false"
      @sent="onSent"
      @reverse-pending="onReversePending"
    />
  </article>
</template>

<style scoped>
/* 人物網格卡（§3.3）：4:5 照片＋文字；單卡寬度上限 240px；整張卡由姓名連結的 ::after 撐成可點擊 */
.person-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  width: 100%;
  max-width: 240px;
  min-width: 0;
  color: var(--ink);
}

.person-card__media {
  position: relative;
  aspect-ratio: 4 / 5;
  max-height: 300px;
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--fill);
  transition:
    transform var(--dur-base) var(--ease-out),
    box-shadow var(--dur-base) var(--ease-out);
}

.person-card__media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  -webkit-touch-callout: none;
  transition: transform var(--dur-base) var(--ease-out);
}

@media (hover: hover) and (pointer: fine) {
  .person-card:hover .person-card__media {
    transform: translateY(-2px);
    box-shadow: var(--shadow-2);
  }

  .person-card:hover .person-card__media img {
    transform: scale(1.03);
  }
}

.person-card__two-way {
  position: absolute;
  top: var(--sp-3);
  left: var(--sp-3);
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  max-width: calc(100% - 64px);
  height: 28px;
  padding: 0 10px;
  border-radius: var(--r-pill);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  white-space: nowrap;
}

.person-card__save {
  position: absolute;
  top: var(--sp-2);
  right: var(--sp-2);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: color-mix(in srgb, var(--surface) 85%, transparent);
  color: var(--ink);
  cursor: pointer;
  user-select: none;
  transition: transform var(--dur-press) var(--ease-out);
}

/* 視覺 36px，點擊區擴張到 44px */
.person-card__save::after {
  content: '';
  position: absolute;
  inset: -4px;
}

.person-card__save:active {
  transform: scale(0.92);
}

.person-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 0;
}

.person-card__name {
  margin: 0;
  font-size: var(--fs-card);
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
}

.person-card__link {
  display: block;
  overflow: hidden;
  color: var(--ink);
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.person-card__link::after {
  content: '';
  position: absolute;
  inset: 0;
}

.person-card__meta {
  margin: 0;
  overflow: hidden;
  color: var(--muted);
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.person-card__reason {
  display: -webkit-box;
  margin: 0;
  overflow: hidden;
  color: var(--ink-2);
  font-size: var(--fs-small);
  line-height: var(--lh-tight);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.person-card__reason::before {
  content: '';
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--accent-ink);
  vertical-align: middle;
}

.person-card__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: var(--sp-1);
}

.person-card__more {
  color: var(--muted);
  font-size: var(--fs-small);
}

.person-card__action {
  position: relative;
  z-index: 2;
  display: flex;
  margin-top: auto;
}

.person-card__action > * {
  flex: 1;
}
</style>
