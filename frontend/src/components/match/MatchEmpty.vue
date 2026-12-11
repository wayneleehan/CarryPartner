<script setup lang="ts">
import { PhArrowClockwise, PhSlidersHorizontal } from '@phosphor-icons/vue'
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'

defineProps<{
  /** 'done'：看完所有推薦；'error'：載入失敗 */
  variant: 'done' | 'error'
  message?: string
  /** 顯示「完成 Profile 讓推薦更準」橫條 */
  incompleteProfile?: boolean
  canReview?: boolean
  loading?: boolean
}>()
const emit = defineEmits<{ review: []; retry: [] }>()
</script>

<template>
  <div class="empty" :class="`empty--${variant}`">
    <div v-if="variant === 'done' && incompleteProfile" class="empty__banner">
      <span>完成 Profile 讓推薦更準</span>
      <PillButton size="sm" variant="accent" to="/me/profile/edit">前往完成</PillButton>
    </div>

    <div class="empty__blob" aria-hidden="true">
      <Emoji :name="variant === 'done' ? 'match-done' : 'load-failed'" :size="56" />
    </div>

    <template v-if="variant === 'done'">
      <h2 class="empty__title">今天先到這裡</h2>
      <p class="empty__text">你已經看完所有推薦。</p>
      <div class="empty__actions">
        <PillButton v-if="canReview" variant="solid" :loading="loading" @click="emit('review')">
          <PhArrowClockwise :size="16" aria-hidden="true" />再看一次略過的人
        </PillButton>
        <PillButton variant="outline" to="/people">
          <PhSlidersHorizontal :size="16" aria-hidden="true" />進階找人
        </PillButton>
      </div>
    </template>

    <template v-else>
      <h2 class="empty__title">載入失敗</h2>
      <p class="empty__text">{{ message || '暫時連不上，請再試一次。' }}</p>
      <div class="empty__actions">
        <PillButton variant="solid" :loading="loading" @click="emit('retry')">重試</PillButton>
      </div>
    </template>
  </div>
</template>

<style scoped>
.empty {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--sp-3);
  width: 100%;
  height: 100%;
  padding: var(--sp-6) var(--sp-4);
  text-align: center;
}
.empty__banner {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
  padding: var(--sp-2) var(--sp-2) var(--sp-2) var(--sp-4);
  border-radius: var(--r-lg);
  background: var(--sand-1);
  font-size: var(--fs-small);
  text-align: left;
}
.empty__blob {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 112px;
  height: 112px;
  border-radius: 50% 45% 55% 50%;
  background: var(--accent-soft);
}
.empty__title {
  margin: var(--sp-2) 0 0;
  font-family: var(--font-serif);
  font-size: var(--fs-h2);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}
.empty__text {
  margin: 0;
  font-size: var(--fs-body);
  color: var(--muted);
}
.empty__actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-3);
  margin-top: var(--sp-3);
}
</style>
