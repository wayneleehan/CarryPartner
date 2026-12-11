<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { PhBell, PhBellSlash, PhCheck } from '@phosphor-icons/vue'
import { ApiError } from '@/api/errors'
import { useToastStore } from '@/stores/toast'
import { disablePush, enablePush, getPushState, type PushState } from '@/utils/push'

const toast = useToastStore()
const state = ref<PushState | 'loading'>('loading')
const busy = ref(false)

const isOn = computed(() => state.value === 'on')
const canToggle = computed(() => state.value === 'on' || state.value === 'off')

onMounted(async () => {
  try {
    state.value = await getPushState()
  } catch {
    state.value = 'unsupported'
  }
})

async function onToggle(): Promise<void> {
  if (!canToggle.value || busy.value) return
  busy.value = true
  try {
    state.value = isOn.value ? await disablePush() : await enablePush()
    if (state.value === 'on') toast.push({ text: '已開啟通知', kind: 'success' })
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '無法變更通知設定，請稍後再試', kind: 'error' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="push">
    <div class="push-row">
      <div class="push-text">
        <p id="push-label" class="push-title">
          <component :is="isOn ? PhBell : PhBellSlash" :size="20" :weight="isOn ? 'fill' : 'regular'" aria-hidden="true" />
          推播通知
        </p>
        <p class="push-desc">有人傳訊息、邀請你交流或接受你的邀請時通知你。</p>
      </div>
      <button
        v-if="canToggle || state === 'loading'"
        type="button"
        role="switch"
        class="push-switch"
        :class="{ 'is-on': isOn }"
        :aria-checked="isOn"
        aria-labelledby="push-label"
        :disabled="state === 'loading' || busy"
        @click="onToggle"
      >
        <span class="push-state">
          <PhCheck v-if="isOn" :size="14" weight="bold" aria-hidden="true" />
          {{ isOn ? '已開啟' : '已關閉' }}
        </span>
        <span class="push-knob" aria-hidden="true" />
      </button>
    </div>

    <p v-if="state === 'unsupported'" class="push-note" data-testid="push-unsupported">
      這個瀏覽器或網站目前不支援推播通知。
    </p>
    <p v-else-if="state === 'ios-needs-install'" class="push-note" data-testid="push-ios">
      要先加入主畫面才能收到通知：在 Safari 點「分享」，選「加入主畫面」，再從主畫面開啟嘎哩伴讀。
    </p>
    <p v-else-if="state === 'denied'" class="push-note" data-testid="push-denied">
      通知權限已被封鎖。請到瀏覽器的網站設定（網址列左側的鎖頭或設定圖示）把「通知」改為允許，再回到這裡開啟。
    </p>
  </div>
</template>

<style scoped>
.push {
  display: grid;
  gap: var(--sp-2);
}

.push-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-4);
}

.push-text {
  display: grid;
  gap: var(--sp-1);
  min-width: 0;
}

.push-title {
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  margin: 0;
  color: var(--ink);
  font-weight: 600;
}

.push-desc,
.push-note {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}

.push-switch {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  min-height: 44px;
  padding: 0 var(--sp-3);
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-small);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
}

.push-switch.is-on {
  background: var(--mint-1);
  border-color: var(--ink);
  font-weight: 600;
}

.push-switch:disabled {
  opacity: 0.6;
  cursor: default;
}

.push-state {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.push-knob {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ink);
  opacity: 0.35;
}

.push-switch.is-on .push-knob {
  opacity: 1;
}
</style>
