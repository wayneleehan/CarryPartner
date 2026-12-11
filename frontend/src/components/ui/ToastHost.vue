<script setup lang="ts">
import { PhX } from '@phosphor-icons/vue'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()
</script>

<template>
  <div class="toast-host" role="status" aria-live="polite">
    <TransitionGroup name="toast" tag="ul" class="toast-host__list">
      <li
        v-for="item in toast.items"
        :key="item.id"
        class="toast"
        :class="`is-${item.kind}`"
        :role="item.kind === 'error' ? 'alert' : undefined"
      >
        <span v-if="item.kind === 'error'" class="toast__dot" aria-hidden="true" />
        <span class="toast__text">{{ item.text }}</span>
        <button
          type="button"
          class="toast__close"
          aria-label="關閉通知"
          @click="toast.dismiss(item.id)"
        >
          <PhX :size="14" weight="bold" aria-hidden="true" />
        </button>
      </li>
    </TransitionGroup>
  </div>
</template>

<style scoped>
/* 桌機右下堆疊；手機置底部中央、位於 tab pill 上方 */
.toast-host {
  position: fixed;
  right: var(--page-x);
  bottom: calc(var(--page-x) + env(safe-area-inset-bottom, 0px));
  z-index: 200;
  width: min(360px, calc(100vw - 2 * var(--page-x)));
  pointer-events: none;
}

.toast-host__list {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.toast {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 12px 8px 12px 16px;
  background: var(--ink);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-2);
  color: var(--on-ink);
  font-size: var(--fs-small);
  line-height: 1.5;
  pointer-events: auto;
}

.toast__dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: 0.6em;
  border-radius: var(--r-pill);
  background: var(--danger);
}

.toast__text {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.toast__close {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: -6px -4px -6px 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--on-ink);
  opacity: 0.7;
  cursor: pointer;
}

/* 點擊範圍擴張到 44px */
.toast__close::after {
  content: '';
  position: absolute;
  inset: -6px;
}

.toast__close:focus-visible {
  outline: 2px solid var(--on-ink);
  outline-offset: 0;
}

@media (hover: hover) and (pointer: fine) {
  .toast__close:hover {
    opacity: 1;
  }
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity var(--dur-base) var(--ease-out),
    transform var(--dur-base) var(--ease-out);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

.toast-leave-active {
  position: absolute;
  right: 0;
  left: 0;
}

@media (max-width: 767px) {
  .toast-host {
    right: auto;
    left: 50%;
    transform: translateX(-50%);
    bottom: calc(var(--tabbar-space) + 8px);
  }
}
</style>
