<script setup lang="ts">
import { computed, ref } from 'vue'
import type { UserCard } from '@/api/types'
import CoverPlaceholder from '@/components/ui/CoverPlaceholder.vue'
import TagChip from '@/components/ui/TagChip.vue'
import { assetUrl } from '@/utils/asset'

const props = withDefaults(
  defineProps<{
    card: UserCard
    /** 第 n 位（1 起算）；只有最上層卡片會朗讀 */
    position: number
    total: number
    /** 下一張（疊在後面，縮小、不可互動） */
    isNext?: boolean
  }>(),
  { isNext: false },
)

const HAVE_MAX = 3
const WANT_MAX = 2

const root = ref<HTMLElement | null>(null)
const stampInvite = ref<HTMLElement | null>(null)
const stampSkip = ref<HTMLElement | null>(null)
const photoFailed = ref(false)

const photo = computed(() => (photoFailed.value ? null : assetUrl(props.card.avatar_url)))
const meta = computed(() =>
  [props.card.school, props.card.department, props.card.grade].filter(Boolean).join('・'),
)
const reasons = computed(() => (props.card.match?.reasons ?? []).slice(0, 3))
const haveTags = computed(() => props.card.have_tags.slice(0, HAVE_MAX))
const wantTags = computed(() => props.card.want_tags.slice(0, WANT_MAX))
const extra = computed(
  () =>
    Math.max(0, props.card.have_tags.length - HAVE_MAX) +
    Math.max(0, props.card.want_tags.length - WANT_MAX),
)
const label = computed(
  () => `${props.card.nickname}，第 ${props.position} 位，共 ${props.total} 位`,
)

/**
 * 拖動連動：progress 為 -1..1（負＝略過、正＝邀請），直接寫入 stamp 的 opacity，
 * 不經 Vue 響應式逐幀更新。
 */
function setProgress(progress: number): void {
  const invite = Math.min(Math.max(progress, 0), 1)
  const skip = Math.min(Math.max(-progress, 0), 1)
  for (const [el, v] of [
    [stampInvite.value, invite],
    [stampSkip.value, skip],
  ] as const) {
    if (!el) continue
    el.style.transition = 'none'
    el.style.opacity = String(v)
  }
}

/** 放手回彈時 stamp 淡出 */
function fadeStamps(): void {
  for (const el of [stampInvite.value, stampSkip.value]) {
    if (!el) continue
    el.style.transition = 'opacity var(--dur-fast) var(--ease-out)'
    el.style.opacity = '0'
  }
}

defineExpose({ el: root, setProgress, fadeStamps })
</script>

<template>
  <article
    ref="root"
    class="match-card"
    :class="{ 'is-next': isNext }"
    role="group"
    aria-roledescription="推薦卡片"
    :aria-label="isNext ? undefined : label"
    :aria-hidden="isNext ? 'true' : undefined"
  >
    <div class="match-card__photo">
      <img
        v-if="photo"
        class="match-card__img"
        :src="photo"
        :alt="`${card.nickname} 的照片`"
        draggable="false"
        decoding="async"
        :fetchpriority="isNext ? 'auto' : 'high'"
        @error="photoFailed = true"
      />
      <CoverPlaceholder v-else :text="card.nickname" :seed="String(card.id)" />
      <span v-if="card.match?.two_way" class="match-card__flag">雙向互補</span>
      <span ref="stampInvite" class="match-card__stamp match-card__stamp--invite" aria-hidden="true">邀請</span>
      <span ref="stampSkip" class="match-card__stamp match-card__stamp--skip" aria-hidden="true">略過</span>
    </div>

    <div class="match-card__info">
      <h2 class="match-card__name">{{ card.nickname }}</h2>
      <p v-if="meta" class="match-card__meta">{{ meta }}</p>
      <ul v-if="reasons.length" class="match-card__reasons">
        <li v-for="(reason, i) in reasons" :key="i" :class="{ 'is-extra': i >= 2 }">{{ reason }}</li>
      </ul>
      <div v-if="haveTags.length || wantTags.length" class="match-card__tags">
        <TagChip v-for="t in haveTags" :key="`h${t.id}`" :label="t.name" kind="have" size="sm" />
        <TagChip v-for="t in wantTags" :key="`w${t.id}`" :label="t.name" kind="want" size="sm" />
        <span v-if="extra > 0" class="match-card__more">+{{ extra }}</span>
      </div>
    </div>
  </article>
</template>

<style scoped>
.match-card {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--r-xl);
  background: var(--surface);
  box-shadow: var(--shadow-3);
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: none;
  transform-origin: 50% 80%;
  backface-visibility: hidden;
}
.match-card:not(.is-next) {
  z-index: 2;
  will-change: transform;
  cursor: grab;
}
.match-card.is-next {
  z-index: 1;
  transform: scale(0.95) translateY(10px);
  transition: transform var(--dur-fast) var(--ease-out);
  pointer-events: none;
}

.match-card__photo {
  position: relative;
  /* 預設約 60%；資訊區內容多時照片讓出空間，但至少留 40% */
  flex: 1 1 60%;
  min-height: 40%;
  overflow: hidden;
  background: var(--accent-soft);
}
.match-card__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  -webkit-touch-callout: none;
  pointer-events: none;
}
/* 照片底緣柔和漸層，只為銜接資訊區 */
.match-card__photo::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 24px;
  background: linear-gradient(to bottom, transparent, var(--surface));
  pointer-events: none;
}
.match-card__flag {
  position: absolute;
  top: var(--sp-3);
  left: var(--sp-3);
  display: inline-flex;
  align-items: center;
  height: 28px;
  padding: 0 var(--sp-3);
  border-radius: var(--r-pill);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  box-shadow: var(--shadow-1);
}

.match-card__stamp {
  position: absolute;
  top: var(--sp-5);
  display: inline-flex;
  align-items: center;
  height: 40px;
  padding: 0 var(--sp-4);
  border-radius: var(--r-pill);
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  letter-spacing: 0.08em;
  opacity: 0;
  pointer-events: none;
}
.match-card__stamp--invite {
  left: var(--sp-5);
  transform: rotate(-8deg);
  background: var(--mint-1);
  border: 3px solid var(--ink);
  color: var(--ink);
}
.match-card__stamp--skip {
  right: var(--sp-5);
  transform: rotate(8deg);
  background: transparent;
  border: 3px solid var(--nope);
  color: var(--nope);
}
@media (prefers-reduced-motion: reduce) {
  .match-card__stamp--invite,
  .match-card__stamp--skip {
    transform: none;
  }
}

.match-card__info {
  position: relative;
  flex: 0 0 auto;
  max-height: 60%;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4) var(--sp-5) var(--sp-5);
  overflow: hidden;
}
.match-card__name {
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--font-serif);
  font-size: 28px;
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}
.match-card__meta {
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--fs-small);
  color: var(--muted);
}
.match-card__reasons {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  margin: var(--sp-1) 0 0;
  padding: 0;
  list-style: none;
}
.match-card__reasons li {
  position: relative;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow: hidden;
  padding-left: var(--sp-4);
  font-size: 14px;
  line-height: var(--lh-tight);
  color: var(--ink);
}
.match-card__reasons li::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0.5em;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-ink);
}
.match-card__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  margin-top: var(--sp-1);
}
.match-card__more {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 var(--sp-2);
  border-radius: var(--r-pill);
  background: var(--fill);
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  color: var(--muted);
}

/* 矮螢幕（375x667 等）：照片可縮、原因只留 2 條單行、tag 單行 */
@media (max-height: 720px) {
  .match-card__info {
    padding-top: var(--sp-3);
    padding-bottom: var(--sp-4);
  }
  .match-card__name {
    font-size: 24px;
  }
  .match-card__reasons li {
    -webkit-line-clamp: 1;
    line-clamp: 1;
  }
  .match-card__reasons li.is-extra {
    display: none;
  }
  .match-card__tags {
    max-height: 28px;
    flex-wrap: nowrap;
  }
}
</style>
