<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

type Variant = 'outline' | 'solid' | 'ghost' | 'accent' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    size?: Size
    to?: RouteLocationRaw
    href?: string
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
  }>(),
  {
    variant: 'outline',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
  },
)

const emit = defineEmits<{ click: [event: MouseEvent] }>()

const inactive = computed(() => props.disabled || props.loading)
// 停用中的連結不渲染成 <a>／RouterLink：無法 Tab 聚焦、也不會導航
const inert = computed(() => inactive.value && Boolean(props.to || props.href))
const tag = computed(() => {
  if (inert.value) return 'span'
  if (props.to) return RouterLink
  return props.href ? 'a' : 'button'
})
const tagAttrs = computed(() => {
  if (inert.value) return { tabindex: -1 }
  if (props.to) return { to: props.to }
  if (props.href) return { href: props.href }
  return { type: props.type, disabled: inactive.value }
})
const classes = computed(() => [
  'pill',
  `pill--${props.variant}`,
  `pill--${props.size}`,
  { 'is-disabled': inactive.value, 'is-loading': props.loading },
])

function onClick(event: MouseEvent): void {
  if (inactive.value) {
    event.preventDefault()
    return
  }
  emit('click', event)
}
</script>

<template>
  <component
    :is="tag"
    v-bind="tagAttrs"
    :class="classes"
    :aria-disabled="inactive ? 'true' : undefined"
    :aria-busy="loading ? 'true' : undefined"
    @click="onClick"
  >
    <span class="pill-label"><slot /></span>
    <span v-if="loading" class="pill-dots" aria-hidden="true"><i /><i /><i /></span>
  </component>
</template>

<style scoped>
.pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  line-height: 1;
  white-space: nowrap;
  text-decoration: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  cursor: pointer;
  transition:
    background-color var(--dur-fast) ease,
    color var(--dur-fast) ease,
    border-color var(--dur-fast) ease,
    transform var(--dur-press) var(--ease-out);
}

.pill:active:not(.is-disabled) {
  transform: scale(0.97);
}

.pill-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.pill-label :deep(svg) {
  width: 16px;
  height: 16px;
  flex: none;
}

/* 尺寸：sm 36（點擊區擴張至 44）、md 44、lg 52 */
.pill--sm {
  min-height: var(--btn-h-sm);
  padding: 0 16px;
}

.pill--sm::after {
  content: '';
  position: absolute;
  inset: -4px;
}

.pill--md {
  min-height: var(--btn-h);
  padding: 0 20px;
}

.pill--lg {
  min-height: var(--btn-h-lg);
  padding: 0 20px;
}

/* solid（primary）：近黑底、米白字 */
.pill--solid {
  background: var(--ink);
  color: var(--on-ink);
}

/* outline（secondary）：米色填底、無框 */
.pill--outline {
  background: var(--fill-strong);
  color: var(--ink);
}

/* ghost：透明文字型 */
.pill--ghost {
  background: transparent;
  color: var(--ink);
}

/* accent：薄荷底＋細邊框（淡色在米底上須有邊）、字 ink */
.pill--accent {
  background: var(--accent);
  border-color: var(--accent-line);
  color: var(--ink);
}

/* danger */
.pill--danger {
  background: var(--fill-strong);
  color: var(--danger);
}

@media (hover: hover) and (pointer: fine) {
  .pill--solid:hover:not(.is-disabled) {
    background: var(--ink-hover);
  }

  .pill--outline:hover:not(.is-disabled) {
    background: var(--sand-3);
  }

  .pill--ghost:hover:not(.is-disabled) {
    background: var(--fill);
  }

  .pill--accent:hover:not(.is-disabled) {
    background: var(--accent-strong);
  }
}

/* 按下瞬間（觸控也有回饋） */
.pill--accent:active:not(.is-disabled) {
  background: var(--accent-strong);
}

.pill.is-disabled {
  background: var(--fill);
  border-color: transparent;
  color: var(--grey);
  opacity: 0.45;
  cursor: not-allowed;
}

.pill--ghost.is-disabled {
  background: transparent;
}

a.pill.is-disabled {
  pointer-events: none;
}

.pill.is-loading .pill-label {
  visibility: hidden;
}

.pill-dots {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.pill-dots i {
  width: 6px;
  height: 6px;
  border-radius: var(--r-pill);
  background: currentColor;
  animation: pill-dot 900ms ease-in-out infinite;
}

.pill-dots i:nth-child(2) {
  animation-delay: 150ms;
}

.pill-dots i:nth-child(3) {
  animation-delay: 300ms;
}

@keyframes pill-dot {
  0%,
  80%,
  100% {
    opacity: 0.25;
    transform: translateY(0);
  }
  40% {
    opacity: 1;
    transform: translateY(-3px);
  }
}
</style>
