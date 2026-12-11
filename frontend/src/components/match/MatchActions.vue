<script setup lang="ts">
import { ref } from 'vue'
import { PhHeart, PhInfo, PhX } from '@phosphor-icons/vue'
import HeartBurst from '@/components/fx/HeartBurst.vue'

defineProps<{ disabled?: boolean }>()
const emit = defineEmits<{ skip: []; info: []; invite: [] }>()

const heartBtn = ref<HTMLButtonElement | null>(null)
const burstRef = ref<InstanceType<typeof HeartBurst> | null>(null)

/** ♥ 提交（按鈕、手勢、鍵盤皆可呼叫）時放出愛心 */
function burst(): void {
  burstRef.value?.burst(heartBtn.value)
}

defineExpose({ burst })
</script>

<template>
  <div class="actions" role="group" aria-label="配對動作">
    <button type="button" class="act act--skip" aria-label="略過" :disabled="disabled" @click="emit('skip')">
      <PhX :size="24" weight="bold" aria-hidden="true" />
    </button>
    <button type="button" class="act act--info" aria-label="查看詳細資料" :disabled="disabled" @click="emit('info')">
      <PhInfo :size="22" weight="regular" aria-hidden="true" />
    </button>
    <span class="act-wrap">
      <button
        ref="heartBtn"
        type="button"
        class="act act--invite"
        aria-label="送出交流邀請"
        :disabled="disabled"
        @click="emit('invite')"
      >
        <PhHeart :size="24" weight="fill" aria-hidden="true" />
      </button>
      <HeartBurst ref="burstRef" />
    </span>
  </div>
</template>

<style scoped>
.actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-5);
  height: 76px;
}
.act-wrap {
  position: relative;
  display: inline-flex;
}
.act {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform var(--dur-press) var(--ease-out), opacity var(--dur-fast) var(--ease-out);
}
.act:active:not(:disabled) {
  transform: scale(0.94);
}
.act:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 3px;
}
.act:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.act--skip {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-2);
}
.act--info {
  width: 44px;
  height: 44px;
  background: var(--fill-strong);
  color: var(--ink);
}
.act--invite {
  background: var(--ink);
  color: var(--on-ink);
}
@media (hover: hover) and (pointer: fine) {
  .act--skip:hover:not(:disabled) {
    box-shadow: var(--shadow-3);
  }
  .act--info:hover:not(:disabled) {
    background: var(--sand-3);
  }
}
</style>
