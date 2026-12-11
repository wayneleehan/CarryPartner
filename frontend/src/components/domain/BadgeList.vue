<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { PhCheck } from '@phosphor-icons/vue'
import { giveBadge, withdrawBadge } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { BadgeSummary, BadgeType } from '@/api/types'
import { BADGE_META } from '@/constants'
import { useToastStore } from '@/stores/toast'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'

// 一列最多顯示幾顆，其餘放進「查看全部」sheet
const VISIBLE_MAX = 5

const BADGE_TYPES = Object.keys(BADGE_META) as BadgeType[]

const props = defineProps<{
  badges: BadgeSummary[]
  canGive: boolean
  userId: number
}>()

const emit = defineEmits<{
  changed: []
}>()

const toast = useToastStore()

// 本地副本：送出或收回後即時更新，不必等父層重新載入
const list = ref<BadgeSummary[]>([...props.badges])
watch(
  () => props.badges,
  (next) => {
    list.value = [...next]
  },
)

const root = ref<HTMLElement | null>(null)
const menuId = `${useId()}-menu`
const menuOpen = ref(false)
const busy = ref<BadgeType | null>(null)
const allOpen = ref(false)
const visible = computed(() => list.value.slice(0, VISIBLE_MAX))
const overflow = computed(() => Math.max(0, list.value.length - VISIBLE_MAX))
const givenTypes = computed(
  () => new Set(list.value.filter((b) => b.given_by_me).map((b) => b.badge_type)),
)

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'not_connected') return '建立連結後才能送 badge'
    if (e.code === 'blocked') return '目前無法送 badge'
    if (e.code === 'badge_already_given') return '你已經送過這個 badge'
    return e.detail
  }
  return '操作失敗，請稍後再試'
}

// 收回後只更新本人的勾選狀態，不在本地扣 count：收到者可能隱藏了 badge，
// 隱藏的 badge 不計入 count，本地扣減會算錯。數字由父層 changed 之後重新載入。
function markWithdrawn(type: BadgeType): void {
  list.value = list.value.map((b) =>
    b.badge_type === type ? { ...b, given_by_me: false } : b,
  )
}

// 觸發鈕是帶 aria-controls 的按鈕（PillButton 的 attrs 會落到 button 上）
function triggerEl(): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>('[aria-controls]') ?? null
}

function closeMenu(returnFocus = false): void {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (returnFocus) triggerEl()?.focus()
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu(true)
}

function onDocumentPointerdown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (target && root.value?.contains(target)) return
  closeMenu()
}

// 焦點移到選單外才關閉；relatedTarget 為 null 時不關
function onFocusout(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && root.value && !root.value.contains(next)) closeMenu()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
  document.addEventListener('pointerdown', onDocumentPointerdown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  document.removeEventListener('pointerdown', onDocumentPointerdown)
})

async function toggle(type: BadgeType): Promise<void> {
  if (busy.value) return
  const given = givenTypes.value.has(type)
  busy.value = type
  try {
    if (given) {
      await withdrawBadge(props.userId, type)
      markWithdrawn(type)
    } else {
      list.value = await giveBadge(props.userId, { badge_type: type })
    }
    emit('changed')
  } catch (e) {
    toast.push({ text: errorText(e), kind: 'error' })
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <section ref="root" class="badges" @focusout="onFocusout">
    <div class="badges__head">
      <h2 class="badges__title">Badge</h2>
      <PillButton
        v-if="canGive"
        size="sm"
        :aria-expanded="menuOpen ? 'true' : 'false'"
        :aria-controls="menuId"
        @click="menuOpen ? closeMenu() : (menuOpen = true)"
      >
        送 badge
      </PillButton>
    </div>

    <p v-if="list.length === 0" class="badges__empty">尚未收到 badge</p>
    <ul v-else class="badges__list">
      <li v-for="b in visible" :key="b.badge_type" class="badges__item">
        <span class="badges__icon"><Emoji :name="b.badge_type" :size="24" /></span>
        <span class="badges__label">{{ b.label }}</span>
        <span class="badges__count">×{{ b.count }}</span>
      </li>
      <li v-if="overflow > 0" class="badges__more">
        <PillButton variant="ghost" size="sm" @click="allOpen = true">查看全部（{{ list.length }}）</PillButton>
      </li>
    </ul>

    <ul v-if="canGive" v-show="menuOpen" :id="menuId" class="badges__menu" aria-label="送 badge 選單">
      <li v-for="type in BADGE_TYPES" :key="type">
        <button
          type="button"
          class="badges__option"
          :class="{ 'is-given': givenTypes.has(type) }"
          :aria-pressed="givenTypes.has(type) ? 'true' : 'false'"
          :disabled="busy !== null"
          @click="toggle(type)"
        >
          <span class="badges__icon badges__icon--sm"><Emoji :name="type" :size="20" /></span>
          <span class="badges__option-label">{{ BADGE_META[type].label }}</span>
          <PhCheck v-if="givenTypes.has(type)" :size="16" weight="bold" aria-hidden="true" class="badges__check" />
        </button>
      </li>
    </ul>

    <BottomSheet :open="allOpen" label="全部 badge" @close="allOpen = false">
      <h3 class="badges__sheet-title">全部 Badge</h3>
      <ul class="badges__all">
        <li v-for="b in list" :key="b.badge_type" class="badges__all-row">
          <span class="badges__icon"><Emoji :name="b.badge_type" :size="24" /></span>
          <span class="badges__label">{{ b.label }}</span>
          <span class="badges__count">×{{ b.count }}</span>
        </li>
      </ul>
    </BottomSheet>
  </section>
</template>

<style scoped>
.badges {
  display: grid;
  gap: var(--sp-3);
  color: var(--ink);
}

.badges__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
}

.badges__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
}

.badges__empty {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.badges__list,
.badges__menu,
.badges__all {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

/* Badge：40px 圓形 --fill 底放 emoji，右側名稱與數量 */
.badges__item {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  min-width: 0;
  padding: var(--sp-1) var(--sp-4) var(--sp-1) var(--sp-1);
  border: 1px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface);
  font-size: var(--fs-small);
}

.badges__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: var(--fill);
}

.badges__icon--sm {
  width: 32px;
  height: 32px;
}

.badges__label {
  font-weight: var(--fw-medium);
}

.badges__count {
  color: var(--muted);
}

.badges__more {
  display: inline-flex;
  align-items: center;
}

.badges__menu {
  flex-direction: column;
  gap: 0;
  padding: var(--sp-1);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
}

.badges__option {
  display: flex;
  width: 100%;
  min-height: 44px;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-1) var(--sp-3);
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-btn);
  text-align: left;
  cursor: pointer;
}

.badges__option:active:not(:disabled) {
  background: var(--fill);
}

@media (hover: hover) and (pointer: fine) {
  .badges__option:hover:not(:disabled) {
    background: var(--fill);
  }
}

.badges__option:disabled {
  opacity: 0.5;
  cursor: default;
}

/* 已送出：字重 600＋✓，不只靠顏色 */
.badges__option.is-given {
  font-weight: var(--fw-semibold);
}

.badges__option-label {
  flex: 1;
}

.badges__check {
  color: var(--accent-ink);
}

.badges__sheet-title {
  margin: 0 0 var(--sp-3);
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
}

.badges__all {
  flex-direction: column;
  gap: 0;
}

.badges__all-row {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 56px;
  padding-block: var(--sp-2);
  font-size: var(--fs-body);
}

.badges__all-row + .badges__all-row {
  border-top: 1px solid var(--line);
}

.badges__all-row .badges__label {
  flex: 1;
}
</style>
