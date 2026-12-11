<script setup lang="ts">
import { ref, toRef, watch } from 'vue'
import { PhX } from '@phosphor-icons/vue'
import IconButton from './IconButton.vue'
import { useBackdropDismiss, useBodyScrollLock, useFocusTrap } from '@/composables/useFocusTrap'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** 無障礙名稱（aria-label） */
    label?: string
  }>(),
  { label: '' },
)

const emit = defineEmits<{ close: [] }>()

/** 下拉超過此距離（px）即關閉 */
const DISMISS_DISTANCE = 120

const open = toRef(props, 'open')
const panel = ref<HTMLElement | null>(null)

const dragY = ref(0)
const dragging = ref(false)
let startY = 0

function close(): void {
  emit('close')
}

// 每次重新開啟都從原位開始（關閉時若停留在拖曳位置，保留給離場動畫接續）
watch(open, (on) => {
  if (on) {
    dragY.value = 0
    dragging.value = false
  }
})

function onDragStart(event: PointerEvent): void {
  dragging.value = true
  startY = event.clientY
  const target = event.currentTarget as HTMLElement | null
  target?.setPointerCapture?.(event.pointerId)
}

function onDragMove(event: PointerEvent): void {
  if (!dragging.value) return
  dragY.value = Math.max(0, event.clientY - startY)
}

function onDragEnd(): void {
  if (!dragging.value) return
  dragging.value = false
  if (dragY.value > DISMISS_DISTANCE) {
    close()
  } else {
    dragY.value = 0
  }
}

const backdrop = useBackdropDismiss(close)

useFocusTrap(panel, open, { onEscape: close })
useBodyScrollLock(open)
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div
        v-if="open"
        class="bottom-sheet"
        @pointerdown="backdrop.onPointerdown"
        @pointerup="backdrop.onPointerup"
        @click="backdrop.onClick"
      >
        <div
          ref="panel"
          class="bottom-sheet__panel"
          :class="{ 'is-dragging': dragging }"
          :style="{ translate: `0 ${dragY}px` }"
          role="dialog"
          aria-modal="true"
          :aria-label="label || undefined"
          tabindex="-1"
        >
          <div
            class="bottom-sheet__grip"
            role="presentation"
            @pointerdown="onDragStart"
            @pointermove="onDragMove"
            @pointerup="onDragEnd"
            @pointercancel="onDragEnd"
          >
            <span class="bottom-sheet__bar" aria-hidden="true" />
          </div>
          <IconButton :icon="PhX" label="關閉" size="sm" class="bottom-sheet__close" @click="close" />
          <div class="bottom-sheet__body">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.bottom-sheet {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: flex-end;
  background: var(--scrim);
}

.bottom-sheet__panel {
  position: relative;
  width: 100%;
  max-height: 85dvh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-radius: var(--r-xl) var(--r-xl) 0 0;
  outline: none;
  padding-bottom: calc(var(--sp-4) + env(safe-area-inset-bottom, 0px));
  overflow: hidden;
  transition:
    transform var(--dur-sheet) var(--ease-out),
    translate var(--dur-base) var(--ease-out);
}

.bottom-sheet__panel.is-dragging {
  transition: none;
}

.bottom-sheet__grip {
  flex: none;
  display: flex;
  justify-content: center;
  align-items: center;
  height: 28px;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.bottom-sheet__bar {
  display: block;
  width: 36px;
  height: 4px;
  border-radius: var(--r-pill);
  background: var(--line-strong);
}

.bottom-sheet__close {
  position: absolute;
  top: 8px;
  right: 12px;
  z-index: 1;
}

.bottom-sheet__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 0 20px 16px;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  overscroll-behavior: contain;
}

.sheet-enter-active {
  transition: opacity var(--dur-sheet) var(--ease-out);
}

.sheet-leave-active {
  transition: opacity var(--dur-base) var(--ease-out);
}

.sheet-enter-active .bottom-sheet__panel {
  transition:
    transform var(--dur-sheet) var(--ease-out),
    translate var(--dur-base) var(--ease-out);
}

.sheet-leave-active .bottom-sheet__panel {
  transition:
    transform var(--dur-base) var(--ease-out),
    translate var(--dur-base) var(--ease-out);
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-from .bottom-sheet__panel,
.sheet-leave-to .bottom-sheet__panel {
  transform: translateY(100%);
}

/* >=768：置中 dialog */
@media (min-width: 768px) {
  .bottom-sheet {
    align-items: center;
    justify-content: center;
    padding: var(--page-x);
  }

  .bottom-sheet__panel {
    width: min(480px, 100%);
    max-height: calc(100dvh - 2 * var(--page-x));
    border-radius: var(--r-xl);
    box-shadow: var(--shadow-3);
    padding-bottom: var(--sp-2);
  }

  .bottom-sheet__grip {
    height: 20px;
    cursor: default;
    pointer-events: none;
  }

  .bottom-sheet__bar {
    display: none;
  }

  .sheet-enter-from .bottom-sheet__panel,
  .sheet-leave-to .bottom-sheet__panel {
    transform: scale(0.98);
  }
}
</style>
