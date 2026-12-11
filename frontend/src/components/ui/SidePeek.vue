<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { PhX } from '@phosphor-icons/vue'
import IconButton from './IconButton.vue'
import BottomSheet from './BottomSheet.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useBackdropDismiss, useBodyScrollLock, useFocusTrap } from '@/composables/useFocusTrap'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** 無障礙名稱（aria-label） */
    title?: string
  }>(),
  { title: '' },
)

const emit = defineEmits<{ close: [] }>()

/** < 768px 改用 BottomSheet 呈現（Luma 的手機行為） */
const isNarrow = useMediaQuery('(max-width: 767px)')

const open = toRef(props, 'open')
const panel = ref<HTMLElement | null>(null)

function close(): void {
  emit('close')
}

// 窄螢幕時由內部的 BottomSheet 負責焦點與捲動鎖定，這裡不重複註冊
const desktopActive = computed(() => props.open && !isNarrow.value)

const backdrop = useBackdropDismiss(close)

useFocusTrap(panel, desktopActive, { onEscape: close })
useBodyScrollLock(desktopActive)
</script>

<template>
  <BottomSheet v-if="isNarrow" :open="open" :label="title" @close="close">
    <slot />
  </BottomSheet>

  <Teleport v-else to="body">
    <Transition name="peek">
      <div
        v-if="open"
        class="side-peek-overlay"
        @pointerdown="backdrop.onPointerdown"
        @pointerup="backdrop.onPointerup"
        @click="backdrop.onClick"
      >
        <aside
          ref="panel"
          class="side-peek"
          role="dialog"
          aria-modal="true"
          :aria-label="title || undefined"
          tabindex="-1"
        >
          <IconButton :icon="PhX" label="關閉" size="sm" class="side-peek__close" @click="close" />
          <div class="side-peek__body">
            <slot />
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.side-peek-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: var(--scrim);
}

/* 桌機：右側全高面板，寬 440px，左側圓角 */
.side-peek {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(440px, 100%);
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-radius: var(--r-xl) 0 0 var(--r-xl);
  box-shadow: var(--shadow-3);
  outline: none;
  overflow: hidden;
}

.side-peek__close {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 1;
}

.side-peek__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 60px 24px 24px;
  overscroll-behavior: contain;
}

.peek-enter-active {
  transition: opacity var(--dur-sheet) var(--ease-out);
}

.peek-leave-active {
  transition: opacity var(--dur-base) var(--ease-out);
}

.peek-enter-active .side-peek {
  transition: transform var(--dur-sheet) var(--ease-out);
}

.peek-leave-active .side-peek {
  transition: transform var(--dur-base) var(--ease-out);
}

.peek-enter-from,
.peek-leave-to {
  opacity: 0;
}

.peek-enter-from .side-peek,
.peek-leave-to .side-peek {
  transform: translateX(100%);
}
</style>
