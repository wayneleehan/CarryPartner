<script setup lang="ts">
import { ref, toRef, useId } from 'vue'
import { PhX } from '@phosphor-icons/vue'
import IconButton from './IconButton.vue'
import { useBackdropDismiss, useBodyScrollLock, useFocusTrap } from '@/composables/useFocusTrap'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    /** 確認類對話框用 alertdialog */
    dialogRole?: 'dialog' | 'alertdialog'
  }>(),
  { dialogRole: 'dialog' },
)

const emit = defineEmits<{ close: [] }>()

const open = toRef(props, 'open')
const panel = ref<HTMLElement | null>(null)
const titleId = `${useId()}-title`

function close(): void {
  emit('close')
}

const backdrop = useBackdropDismiss(close)

useFocusTrap(panel, open, { onEscape: close })
useBodyScrollLock(open)
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="modal"
        @pointerdown="backdrop.onPointerdown"
        @pointerup="backdrop.onPointerup"
        @click="backdrop.onClick"
      >
        <div
          ref="panel"
          class="modal__panel"
          :role="dialogRole"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
        >
          <header class="modal__head">
            <h2 :id="titleId" class="modal__title">{{ title }}</h2>
            <IconButton :icon="PhX" label="關閉" size="sm" class="modal__close" @click="close" />
          </header>
          <div class="modal__body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="modal__foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--page-x);
  background: var(--scrim);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.modal__panel {
  position: relative;
  width: min(480px, 100%);
  max-height: calc(100dvh - 2 * var(--page-x));
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-radius: var(--r-xl);
  box-shadow: var(--shadow-3);
  outline: none;
}

.modal__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 20px 0;
}

.modal__title {
  min-width: 0;
  padding-top: 6px;
  font-family: var(--font-sans);
  font-size: var(--fs-h3);
  line-height: var(--lh-tight);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.modal__close {
  flex: none;
}

.modal__body {
  padding: 12px 20px 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
}

.modal__foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
  padding: 0 20px 20px;
}

/* 進出場：遮罩淡入、面板 scale 0.98→1 */
.modal-enter-active,
.modal-leave-active {
  transition: opacity var(--dur-base) var(--ease-out);
}

.modal-enter-active .modal__panel,
.modal-leave-active .modal__panel {
  transition:
    transform var(--dur-base) var(--ease-out),
    opacity var(--dur-base) var(--ease-out);
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .modal__panel,
.modal-leave-to .modal__panel {
  opacity: 0;
  transform: scale(0.98);
}

/* 手機：一律貼底（sheet）、頂端把手、按鈕並排各半寬 */
@media (max-width: 767px) {
  .modal {
    align-items: flex-end;
    padding: 0;
  }

  .modal__panel {
    width: 100%;
    max-height: 85dvh;
    border-radius: var(--r-xl) var(--r-xl) 0 0;
    padding-bottom: env(safe-area-inset-bottom, 0px);
  }

  .modal__panel::before {
    content: '';
    align-self: center;
    flex: none;
    width: 36px;
    height: 4px;
    margin-top: 8px;
    border-radius: var(--r-pill);
    background: var(--line-strong);
  }

  .modal__head {
    padding-top: 8px;
  }

  .modal__foot {
    flex-wrap: nowrap;
  }

  .modal__foot :slotted(*) {
    flex: 1 1 0;
  }

  .modal-enter-from .modal__panel,
  .modal-leave-to .modal__panel {
    transform: translateY(100%);
  }
}
</style>
