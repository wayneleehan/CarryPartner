<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { MESSAGE_MAX } from './useChat'
import { PhPaperPlaneTilt } from '@phosphor-icons/vue'

const props = withDefaults(
  defineProps<{
    disabled?: boolean
    disabledReason?: string
  }>(),
  { disabled: false, disabledReason: '' },
)

const emit = defineEmits<{ send: [body: string] }>()

const draft = ref('')
const input = ref<HTMLTextAreaElement | null>(null)

const trimmed = computed(() => draft.value.trim())
const overLimit = computed(() => trimmed.value.length > MESSAGE_MAX)
const canSend = computed(() => !props.disabled && trimmed.value.length > 0 && !overLimit.value)

function fit(): void {
  const el = input.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function submit(): void {
  if (!canSend.value) return
  const body = trimmed.value
  draft.value = ''
  emit('send', body)
  void nextTick(() => {
    fit()
    input.value?.focus()
  })
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey) return
  // 輸入法組字中的 Enter 是選字，不送出（keyCode 229 為 Safari 的組字旗標）
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  submit()
}
</script>

<template>
  <form class="composer" :class="{ 'is-disabled': disabled }" @submit.prevent="submit">
    <p v-if="disabled && disabledReason" class="composer__reason">{{ disabledReason }}</p>
    <div class="composer__row">
      <textarea
        ref="input"
        v-model="draft"
        class="composer__input"
        rows="1"
        :disabled="disabled"
        :placeholder="disabled ? '' : '輸入訊息…'"
        aria-label="輸入私訊內容"
        @keydown="onKeydown"
        @input="fit"
      />
      <button type="submit" class="composer__send" :disabled="!canSend" aria-label="送出訊息">
        <PhPaperPlaneTilt :size="22" weight="fill" aria-hidden="true" />
      </button>
    </div>
    <p v-if="overLimit" class="composer__hint" role="alert">訊息最多 {{ MESSAGE_MAX }} 字</p>
  </form>
</template>

<style scoped>
.composer {
  flex-shrink: 0;
  padding: var(--sp-2) 0 calc(var(--sp-2) + env(safe-area-inset-bottom, 0px));
}

.composer__reason {
  margin: 0 0 var(--sp-2);
  font-size: var(--fs-small);
  color: var(--muted);
}

.composer__row {
  display: flex;
  align-items: flex-end;
  gap: var(--sp-2);
}

.composer__input {
  flex: 1;
  min-width: 0;
  min-height: var(--input-h);
  max-height: 160px;
  resize: none;
  overflow-y: auto;
  padding: 13px var(--sp-4);
  border: 1px solid var(--line-strong);
  border-radius: var(--r-xl);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-input); /* 16px：低於 16px 會讓 iOS 放大頁面 */
  line-height: 1.4;
}

.composer__input::placeholder {
  color: var(--muted);
}

.composer__input:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.composer__input:disabled {
  background: var(--fill);
  color: var(--muted);
  cursor: not-allowed;
}

.composer__send {
  flex-shrink: 0;
  display: grid;
  place-items: center;
  width: var(--input-h);
  height: var(--input-h);
  padding: 0;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--ink);
  color: var(--on-ink);
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  transition: transform var(--dur-press) var(--ease-out), background-color var(--dur-fast) ease;
}

.composer__send:active:not(:disabled) {
  transform: scale(0.94);
}

.composer__send:disabled {
  background: var(--fill);
  color: var(--grey);
  cursor: not-allowed;
}

.composer__send:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.composer__hint {
  margin: var(--sp-2) 0 0;
  font-size: var(--fs-xs);
  color: var(--danger);
}
</style>
