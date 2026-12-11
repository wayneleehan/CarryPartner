<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import {
  RouterLink,
  routeLocationKey,
  routerKey,
  type LocationQueryValue,
  type RouteLocationRaw,
} from 'vue-router'

interface TabItem {
  key: string
  label: string
  count?: number
}

interface TabRoute extends TabItem {
  to: RouteLocationRaw
}

const props = withDefaults(
  defineProps<{
    /** modelValue 模式的分頁（role=tablist，方向鍵切換） */
    tabs?: TabItem[]
    /** 目前選中的 key（modelValue 模式） */
    modelValue?: string
    /** routes 模式：每個分頁連到一個路由（RouterLink，外層為 nav）；選中判斷依 path 與 query */
    routes?: TabRoute[]
    ariaLabel?: string
    /** segmented（<=4 項預設）、chips（>4 項預設，橫向捲動）或 underline（舊式底線，需明確指定）；未指定時依項目數自動選 */
    variant?: 'underline' | 'segmented' | 'chips'
  }>(),
  { tabs: () => [], ariaLabel: '分頁', variant: undefined },
)

const emit = defineEmits<{ 'update:modelValue': [key: string] }>()

const itemCount = computed(() => (props.routes ? props.routes.length : props.tabs.length))
const resolvedVariant = computed<'underline' | 'segmented' | 'chips'>(
  () => props.variant ?? (itemCount.value > 4 ? 'chips' : 'segmented'),
)

const rootEl = ref<HTMLElement | null>(null)
const indicator = reactive({ x: 0, width: 0, visible: false })
// 第一次量測定位後才開啟過渡，避免初次渲染時底線從 0 滑入
const animate = ref(false)

// routes 模式才會實際使用；沒有安裝 router 時為 null，不影響 modelValue 模式
const router = inject(routerKey, null)
const route = inject(routeLocationKey, null)

/**
 * 把 query 值正規化成可比較的字串：null／undefined 視為空字串，陣列逐項比較（不會被當成單一值）。
 */
function normalizeQuery(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  const list = Array.isArray(value) ? value : [value]
  return list.map((v) => v ?? '').join('\u0000')
}

/** 目前路由是否符合 to：path 相同，且 to 指定的每個 query 條件都吻合。 */
function matchRoute(to: RouteLocationRaw): { matched: boolean; specificity: number } {
  if (!router || !route) return { matched: false, specificity: 0 }
  const target = router.resolve(to)
  if (target.path !== route.path) return { matched: false, specificity: 0 }
  const matched = Object.entries(target.query).every(
    ([k, v]) => normalizeQuery(route.query[k]) === normalizeQuery(v),
  )
  return { matched, specificity: Object.keys(target.query).length }
}

/** routes 模式：多個吻合時取 query 條件最多的（最具體）；modelValue 模式直接用 modelValue。 */
const activeKey = computed<string | undefined>(() => {
  if (props.routes) {
    let best: { key: string; specificity: number } | undefined
    for (const tab of props.routes) {
      const result = matchRoute(tab.to)
      if (!result.matched) continue
      if (!best || result.specificity > best.specificity) {
        best = { key: tab.key, specificity: result.specificity }
      }
    }
    return best?.key
  }
  return props.modelValue
})

/** modelValue 模式的 roving tabindex：選中項可聚焦；若無選中項則第一個可聚焦。 */
const tabbableKey = computed<string | undefined>(() => {
  const keys = props.tabs.map((t) => t.key)
  if (activeKey.value !== undefined && keys.includes(activeKey.value)) return activeKey.value
  return keys[0]
})

function select(key: string): void {
  emit('update:modelValue', key)
}

function tabElements(): HTMLElement[] {
  return Array.from(rootEl.value?.querySelectorAll<HTMLElement>('[data-key]') ?? [])
}

/** 方向鍵／Home／End 切換（WAI tablist 模式：自動選取並移動焦點）。 */
function onTablistKeydown(event: KeyboardEvent): void {
  if (props.routes) return
  const tabs = props.tabs
  const count = tabs.length
  if (count === 0) return

  const current = Math.max(
    0,
    tabs.findIndex((t) => t.key === tabbableKey.value),
  )
  let next: number
  switch (event.key) {
    case 'ArrowRight':
      next = (current + 1) % count
      break
    case 'ArrowLeft':
      next = (current - 1 + count) % count
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = count - 1
      break
    default:
      return
  }
  event.preventDefault()
  const key = tabs[next]!.key
  select(key)
  void nextTick(() => {
    tabElements()
      .find((el) => el.dataset.key === key)
      ?.focus()
  })
}

function measure(): void {
  const key = activeKey.value
  const el = tabElements().find((n) => n.dataset.key === key)
  if (!el) {
    indicator.visible = false
    return
  }
  // chips：選中項自己有填色，捲到畫面中央
  if (resolvedVariant.value === 'chips') {
    el.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: animate.value ? 'smooth' : 'auto' })
  }
  indicator.x = el.offsetLeft
  indicator.width = el.offsetWidth
  indicator.visible = true
}

watch(
  [activeKey, resolvedVariant, () => props.tabs.length, () => props.routes?.length],
  () => {
    void nextTick(measure)
  },
  { flush: 'post' },
)

onMounted(() => {
  measure()
  void nextTick(() => {
    animate.value = true
  })
  window.addEventListener('resize', measure)
  void document.fonts?.ready.then(measure)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
})

const indicatorStyle = computed(() => ({
  transform: `translateX(${indicator.x}px)`,
  width: `${indicator.width}px`,
}))
</script>

<template>
  <component
    :is="routes ? 'nav' : 'div'"
    ref="rootEl"
    class="tabs"
    :class="`tabs--${resolvedVariant}`"
    :role="routes ? undefined : 'tablist'"
    :aria-label="ariaLabel"
    @keydown="onTablistKeydown"
  >
    <template v-if="routes">
      <RouterLink
        v-for="tab in routes"
        :key="tab.key"
        :data-key="tab.key"
        :to="tab.to"
        class="tabs__tab"
        :class="{ 'is-active': tab.key === activeKey }"
        :aria-current="tab.key === activeKey ? 'page' : undefined"
      >
        {{ tab.label }}<span v-if="tab.count !== undefined" class="tabs__count">{{ tab.count }}</span>
      </RouterLink>
    </template>
    <template v-else>
      <button
        v-for="tab in tabs"
        :key="tab.key"
        :data-key="tab.key"
        type="button"
        role="tab"
        class="tabs__tab"
        :class="{ 'is-active': tab.key === activeKey }"
        :aria-selected="tab.key === activeKey"
        :tabindex="tab.key === tabbableKey ? 0 : -1"
        @click="select(tab.key)"
      >
        {{ tab.label }}<span v-if="tab.count !== undefined" class="tabs__count">{{ tab.count }}</span>
      </button>
    </template>
    <span
      class="tabs__indicator"
      :class="{ 'is-hidden': !indicator.visible, 'is-animated': animate }"
      :style="indicatorStyle"
      aria-hidden="true"
    />
  </component>
</template>

<style scoped>
.tabs {
  position: relative;
  display: flex;
  width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tabs__tab {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: none;
  border: 1.5px solid transparent;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  white-space: nowrap;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  transition:
    color var(--dur-fast) var(--ease-out),
    background-color var(--dur-fast) var(--ease-out);
}

.tabs__tab:active {
  transform: scale(0.97);
}

.tabs__tab.is-active {
  color: var(--ink);
  font-weight: var(--fw-semibold);
}

.tabs__tab:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.tabs__count {
  font-size: var(--fs-xs);
  font-weight: var(--fw-regular);
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

/* segmented：軌道＋滑動的白色 pill */
.tabs--segmented {
  align-items: center;
  gap: 0;
  min-height: 40px;
  padding: 4px;
  border-radius: var(--r-pill);
  background: var(--fill-strong);
}

.tabs--segmented .tabs__tab {
  flex: 1 1 auto;
  min-height: 32px;
  padding: 0 16px;
}

/* 點擊範圍擴張到 44px */
.tabs--segmented .tabs__tab::after {
  content: '';
  position: absolute;
  inset: -6px 0;
}

.tabs--segmented .tabs__indicator {
  top: 4px;
  bottom: 4px;
  left: 0;
  border-radius: var(--r-pill);
  background: var(--surface);
  box-shadow: var(--shadow-1);
}

/* chips：與 ChipGroup 同款，橫向捲動 */
.tabs--chips {
  gap: 8px;
  align-items: center;
}

.tabs--chips .tabs__tab {
  min-height: 36px;
  padding: 0 14px;
  background: var(--fill);
}

.tabs--chips .tabs__tab::after {
  content: '';
  position: absolute;
  inset: -4px 0;
}

.tabs--chips .tabs__tab.is-active {
  background: var(--mint-1);
  border-color: var(--ink);
}

.tabs--chips .tabs__indicator {
  display: none;
}

/* underline：底線式（明確指定才使用），選中以 2px ink 底線＋字 600 */
.tabs--underline {
  gap: 20px;
  border-bottom: 1px solid var(--line);
}

.tabs--underline .tabs__tab {
  min-height: 44px;
  padding: 0 2px;
  border: 0;
}

.tabs--underline .tabs__indicator {
  bottom: 0;
  left: 0;
  height: 2px;
  background: var(--ink);
}

@media (hover: hover) and (pointer: fine) {
  .tabs__tab:hover:not(.is-active) {
    color: var(--ink);
  }

  .tabs--chips .tabs__tab:hover:not(.is-active) {
    background: var(--fill-strong);
  }
}

.tabs__indicator {
  position: absolute;
  pointer-events: none;
  z-index: 0;
}

.tabs__indicator.is-animated {
  transition:
    transform var(--dur-base) var(--ease-out),
    width var(--dur-base) var(--ease-out),
    opacity var(--dur-fast) var(--ease-out);
}

.tabs__indicator.is-hidden {
  opacity: 0;
}
</style>
