<script setup lang="ts">
defineProps<{
  nickname: string
  /** 倒數時間（ms），與 useMatchDeck 的復原窗一致 */
  durationMs: number
}>()
const emit = defineEmits<{ undo: [] }>()
</script>

<template>
  <div class="undo" role="status" aria-live="polite">
    <span class="undo__text">已邀請 {{ nickname }}</span>
    <button type="button" class="undo__btn" @click="emit('undo')">復原</button>
    <span class="undo__bar" :style="{ animationDuration: `${durationMs}ms` }" aria-hidden="true" />
  </div>
</template>

<style scoped>
.undo {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  min-height: 48px;
  padding: 0 var(--sp-2) 0 var(--sp-4);
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--ink);
  color: var(--on-ink);
  box-shadow: var(--shadow-3);
  animation: undo-in var(--dur-fast) var(--ease-out);
}
.undo__text {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: var(--fs-small);
}
.undo__btn {
  flex: none;
  min-width: 64px;
  height: 44px;
  padding: 0 var(--sp-4);
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--mint-1);
  font: inherit;
  font-size: var(--fs-btn);
  font-weight: var(--fw-semibold);
  cursor: pointer;
  touch-action: manipulation;
}
.undo__btn:focus-visible {
  outline: 2px solid var(--mint-1);
  outline-offset: -4px;
}
@media (hover: hover) and (pointer: fine) {
  .undo__btn:hover {
    background: color-mix(in srgb, var(--on-ink) 12%, transparent);
  }
}
/* 倒數條：只動 scaleX（reduced-motion 時由全域規則壓成瞬間，條仍隨元件於 5 秒後被移除） */
.undo__bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--mint-1);
  transform-origin: left center;
  animation: undo-countdown linear forwards;
}
@keyframes undo-countdown {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
@keyframes undo-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .undo {
    animation: none;
  }
  .undo__bar {
    animation: none;
    transform: none;
  }
}
</style>
