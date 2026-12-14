<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PhSlidersHorizontal } from '@phosphor-icons/vue'
import type { UserCard } from '@/api/types'
import MatchActions from '@/components/match/MatchActions.vue'
import MatchDetailBody from '@/components/match/MatchDetailBody.vue'
import MatchDetailSheet from '@/components/match/MatchDetailSheet.vue'
import MatchEmpty from '@/components/match/MatchEmpty.vue'
import SwipeDeck from '@/components/match/SwipeDeck.vue'
import UndoBar from '@/components/match/UndoBar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { UNDO_WINDOW_MS, useMatchDeck } from '@/composables/useMatchDeck'
import { useMediaQuery } from '@/composables/useMediaQuery'
import type { SwipeDir } from '@/composables/useSwipe'
import { useAuthStore } from '@/stores/auth'

const COACH_KEY = 'cp.match.coach'
const COACH_MS = 3000

const route = useRoute()
const auth = useAuthStore()
const deck = useMatchDeck()

const deckRef = ref<InstanceType<typeof SwipeDeck> | null>(null)
const actionsRef = ref<InstanceType<typeof MatchActions> | null>(null)
const detailOpen = ref(false)
const detailCard = ref<UserCard | null>(null)
const coach = ref(false)
let coachTimer: ReturnType<typeof setTimeout> | null = null

const showEmpty = computed(() => !deck.loading.value && !deck.error.value && deck.current.value === null)
const showDeck = computed(() => !deck.loading.value && !deck.error.value && deck.current.value !== null)
const actionsDisabled = computed(() => !showDeck.value)
const incompleteProfile = computed(() => auth.me?.profile_completed === false)

function commit(dir: SwipeDir): void {
  void deckRef.value?.commit(dir)
}

/** 飛出動畫結束後：左＝略過（無 API）、右＝直送邀請 */
function onCommitted(dir: SwipeDir, card: UserCard): void {
  if (dir === 'right') {
    actionsRef.value?.burst()
    deck.invite(card)
  } else {
    deck.skip(card)
  }
}

// 桌機（≥1024）：詳細資料常駐在卡片右側，不再另開 sheet
const wide = useMediaQuery('(min-width: 1024px)')

function openDetail(): void {
  if (!deck.current.value || wide.value) return
  detailCard.value = deck.current.value
  detailOpen.value = true
}

async function fromSheet(dir: SwipeDir): Promise<void> {
  detailOpen.value = false
  await nextTick()
  commit(dir)
}

function dismissCoach(): void {
  if (!coach.value) return
  coach.value = false
  if (coachTimer !== null) {
    clearTimeout(coachTimer)
    coachTimer = null
  }
  try {
    window.localStorage.setItem(COACH_KEY, '1')
  } catch {
    /* 儲存不可用：下次再顯示即可 */
  }
}

function maybeShowCoach(): void {
  try {
    if (window.localStorage.getItem(COACH_KEY)) return
  } catch {
    return
  }
  coach.value = true
  coachTimer = setTimeout(dismissCoach, COACH_MS)
}

function onKeydown(e: KeyboardEvent): void {
  // App.vue 的 out-in 轉場讓離開中的頁面仍掛載：只在 /match 回應
  if (route.name !== 'match' || detailOpen.value || e.repeat) return
  const target = e.target as HTMLElement | null
  const tag = target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
  const key = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && key === 'z') {
    e.preventDefault()
    void deck.undo()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  dismissCoach()
  switch (key) {
    case 'arrowleft':
      e.preventDefault()
      commit('left')
      break
    case 'arrowright':
      e.preventDefault()
      commit('right')
      break
    case 'arrowup':
    case 'i':
      e.preventDefault()
      openDetail()
      break
    case 'enter':
    case ' ':
      // 焦點在按鈕／連結時，Enter／空白鍵屬於它們自己
      if (tag === 'BUTTON' || tag === 'A') return
      e.preventDefault()
      openDetail()
      break
    case 'z':
      void deck.undo()
      break
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', dismissCoach, { capture: true })
  await deck.load()
  if (deck.current.value) maybeShowCoach()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', dismissCoach, { capture: true })
  if (coachTimer !== null) clearTimeout(coachTimer)
})
</script>

<template>
  <section class="match" :class="{ 'has-side': showDeck }" aria-labelledby="match-title">
    <header class="match__top">
      <h1 id="match-title" class="match__title">配對</h1>
      <div class="match__top-end">
        <span v-if="showDeck" class="match__count">{{ deck.queue.value.length }} 位推薦</span>
        <RouterLink to="/people" class="match__adv" aria-label="進階找人">
          <PhSlidersHorizontal :size="20" aria-hidden="true" />
        </RouterLink>
      </div>
    </header>

    <div class="match__stage">
      <div class="match__frame">
        <div v-if="deck.loading.value" class="skel" aria-busy="true" aria-label="載入中">
          <Skeleton shape="tile" class="skel__photo" />
          <div class="skel__info">
            <Skeleton shape="line" class="skel__name" />
            <Skeleton shape="line" />
            <Skeleton shape="line" />
          </div>
        </div>

        <MatchEmpty
          v-else-if="deck.error.value"
          variant="error"
          :message="deck.error.value"
          @retry="deck.load()"
        />

        <MatchEmpty
          v-else-if="showEmpty"
          variant="done"
          :incomplete-profile="incompleteProfile"
          :can-review="deck.skippedCount.value > 0"
          :loading="deck.loading.value"
          @review="deck.reviewSkipped()"
        />

        <SwipeDeck
          v-else
          ref="deckRef"
          :queue="deck.queue.value"
          :position="deck.position.value"
          :total="deck.total.value"
          :restored="deck.restored.value"
          :disabled="detailOpen"
          @commit="onCommitted"
          @tap="openDetail"
        />

        <p v-if="coach && showDeck" class="match__coach">左右滑動，或點下方按鈕</p>
      </div>
    </div>

    <div class="match__dock">
      <div v-if="deck.undoState.value" :key="deck.undoState.value.seq" class="match__undo">
        <UndoBar
          :nickname="deck.undoState.value.card.nickname"
          :duration-ms="UNDO_WINDOW_MS"
          @undo="deck.undo()"
        />
      </div>
      <MatchActions
        ref="actionsRef"
        :disabled="actionsDisabled"
        @skip="commit('left')"
        @info="openDetail"
        @invite="commit('right')"
      />
    </div>

    <p class="match__hint">← 略過　→ 邀請{{ wide ? '' : '　空白鍵 詳細' }}</p>

    <aside v-if="showDeck && deck.current.value" class="match__side" aria-label="推薦對象詳細資料">
      <Transition name="side-swap" mode="out-in">
        <MatchDetailBody :key="deck.current.value.id" :card="deck.current.value" />
      </Transition>
    </aside>

    <p class="sr-only" aria-live="polite">{{ deck.announcement.value }}</p>

    <MatchDetailSheet
      :open="detailOpen"
      :card="detailCard"
      @close="detailOpen = false"
      @skip="fromSheet('left')"
      @invite="fromSheet('right')"
    />
  </section>
</template>

<style scoped>
/* 手機：整頁不捲動。高度 = 視窗 − 頂列（含 safe-area）− 浮動 tab pill 的避讓空間 */
.match {
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--topbar-h) - env(safe-area-inset-top, 0px) - var(--tabbar-space));
  overflow: hidden;
  overscroll-behavior: none;
  touch-action: none;
}
.match__top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 44px;
  padding: 0 var(--page-x);
}
.match__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--fs-h1);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}
.match__top-end {
  display: flex;
  align-items: center;
  gap: var(--sp-1);
}
.match__count {
  font-size: var(--fs-small);
  color: var(--muted);
}
.match__adv {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--ink);
  touch-action: manipulation;
}
.match__adv:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: -2px;
}
@media (hover: hover) and (pointer: fine) {
  .match__adv:hover {
    background: var(--fill);
  }
}

.match__stage {
  flex: 1 1 auto;
  min-height: 0;
  padding: var(--sp-2) var(--page-x);
}
.match__frame {
  position: relative;
  width: 100%;
  height: 100%;
}

.match__dock {
  position: relative;
  flex: none;
}
/* 復原條：浮在動作列正上方、覆蓋卡片底緣，不佔版面高度 */
.match__undo {
  position: absolute;
  left: var(--page-x);
  right: var(--page-x);
  bottom: calc(100% + var(--sp-2));
  z-index: 5;
}

.match__hint {
  display: none;
}
.match__coach {
  position: absolute;
  left: 50%;
  bottom: var(--sp-5);
  z-index: 4;
  margin: 0;
  padding: var(--sp-2) var(--sp-4);
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--on-ink);
  font-size: var(--fs-small);
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: none;
}

/* 載入骨架：與卡片同尺寸 */
.skel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: var(--r-xl);
  background: var(--surface);
  box-shadow: var(--shadow-3);
}
.skel :deep(.skel__photo.skeleton) {
  flex: 0 0 60%;
  width: 100%;
  height: 60%;
  aspect-ratio: auto;
}
.skel__info {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  padding: var(--sp-5);
}
.skel__name {
  width: 50%;
  height: 28px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* 桌機側欄預設不顯示（手機用 sheet） */
.match__side {
  display: none;
}

/* 桌機：置中的 ~420px 卡片，鍵盤提示 */
@media (min-width: 768px) {
  .match {
    height: auto;
    min-height: calc(100dvh - var(--nav-h) - 24px);
    align-items: center;
    justify-content: center;
    overflow: visible;
    touch-action: auto;
    padding-bottom: var(--sp-6);
  }
  .match__top {
    width: min(420px, 100%);
    padding: 0;
  }
  .match__stage {
    flex: none;
    width: min(420px, 100%);
    height: max(360px, min(640px, calc(100dvh - 280px)));
    padding: var(--sp-2) 0;
  }
  .match__dock {
    width: min(420px, 100%);
  }
  .match__undo {
    left: 0;
    right: 0;
  }
  .match__hint {
    display: block;
    margin: var(--sp-3) 0 0;
    font-size: var(--fs-xs);
    color: var(--muted);
  }
}

/* 寬桌機：左卡片＋右側常駐詳細資料，善用橫向空間 */
@media (min-width: 1024px) {
  .match.has-side {
    display: grid;
    grid-template-columns: 420px minmax(320px, 400px);
    grid-template-rows: auto auto auto auto;
    column-gap: 48px;
    align-content: center;
    justify-content: center;
    align-items: start;
  }
  .match.has-side > .match__top,
  .match.has-side > .match__stage,
  .match.has-side > .match__dock,
  .match.has-side > .match__hint {
    grid-column: 1;
    justify-self: center;
  }
  .match.has-side > .match__hint {
    text-align: center;
  }
  /* 詳細資料已常駐右側，「i」按鈕不需要 */
  .match.has-side :deep(.act--info) {
    display: none;
  }
  .match__side {
    grid-column: 2;
    grid-row: 2 / span 3;
    display: block;
    max-height: max(360px, min(640px, calc(100dvh - 280px)));
    margin-top: var(--sp-2);
    padding: var(--sp-6);
    overflow-y: auto;
    background: var(--surface);
    border-radius: var(--r-xl);
    box-shadow: var(--shadow-1, 0 1px 2px rgba(20, 18, 16, 0.06));
    scrollbar-width: thin;
  }
  .side-swap-enter-active,
  .side-swap-leave-active {
    transition:
      opacity var(--dur-fast) var(--ease-out),
      transform var(--dur-fast) var(--ease-out);
  }
  .side-swap-enter-from {
    opacity: 0;
    transform: translateY(8px);
  }
  .side-swap-leave-to {
    opacity: 0;
  }
}
</style>

<!-- 此頁不得捲動（含橡皮筋）；用 :has 避免在離開頁面後殘留 -->
<style>
@media (max-width: 767px) {
  body:has(.match) {
    overflow: hidden;
    overscroll-behavior: none;
  }
}
</style>
