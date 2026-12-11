<script setup lang="ts">
import { getCurrentInstance } from 'vue'
import { PhCheck, PhX } from '@phosphor-icons/vue'

type Kind = 'have' | 'want' | 'trait' | 'need'

const props = withDefaults(
  defineProps<{
    label: string
    category?: string
    kind?: Kind
    selected?: boolean
    removable?: boolean
    size?: 'sm' | 'md'
  }>(),
  { kind: 'have', selected: false, removable: false, size: 'md' },
)

const emit = defineEmits<{ click: []; remove: [] }>()

// 只有掛了 @click 監聽才是互動元件（button、可 Tab）；展示用 chip 是純 span
function isInteractive(): boolean {
  const vnodeProps = getCurrentInstance()?.vnode.props as Record<string, unknown> | null | undefined
  return Boolean(vnodeProps?.onClick)
}
</script>

<template>
  <span
    class="tag-chip"
    :class="[`kind-${props.kind}`, `size-${props.size}`, { 'is-selected': props.selected }]"
  >
    <component
      :is="isInteractive() ? 'button' : 'span'"
      :type="isInteractive() ? 'button' : undefined"
      class="tag-main"
      :aria-pressed="isInteractive() && props.selected ? 'true' : undefined"
      @click="emit('click')"
    >
      <PhCheck v-if="props.selected" :size="12" weight="bold" aria-hidden="true" />
      <span class="tag-label">{{ props.label }}</span>
    </component>
    <button
      v-if="props.removable"
      type="button"
      class="tag-remove"
      :aria-label="`移除 ${props.label}`"
      @click="emit('remove')"
    >
      <PhX :size="12" weight="bold" aria-hidden="true" />
    </button>
  </span>
</template>

<style scoped>
.tag-chip {
  display: inline-flex;
  align-items: stretch;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: var(--r-pill);
  background: var(--fill);
  color: var(--ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  line-height: 1.2;
  overflow: hidden;
}

/* have：淡米底 */
.tag-chip.kind-have {
  background: var(--fill);
}

/* want：透明＋細邊 */
.tag-chip.kind-want {
  background: transparent;
  border-color: var(--line-strong);
}

/* trait：沙黃底 */
.tag-chip.kind-trait {
  background: var(--sand-1);
}

/* need：與 want 同款 */
.tag-chip.kind-need {
  background: transparent;
  border-color: var(--line-strong);
}

/* 選中：薄荷底＋ink 邊框＋✓＋字 600（非色彩線索） */
.tag-chip.is-selected {
  background: var(--mint-1);
  border: 1.5px solid var(--ink);
  font-weight: var(--fw-semibold);
}

.tag-main,
.tag-remove {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
}

button.tag-main,
.tag-remove {
  cursor: pointer;
}

.size-md {
  min-height: 28px;
}

.size-md .tag-main {
  padding: 0 10px;
}

.size-sm {
  min-height: 24px;
}

.size-sm .tag-main {
  padding: 0 8px;
  font-size: var(--fs-xs);
}

.tag-remove {
  padding: 0 8px 0 0;
}

.tag-chip:has(.tag-remove) .tag-main {
  padding-right: 4px;
}

@media (hover: hover) and (pointer: fine) {
  .tag-remove:hover {
    opacity: 0.6;
  }

  button.tag-main:hover {
    background: var(--line);
  }
}
</style>
