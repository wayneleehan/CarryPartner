<script setup lang="ts">
import { computed, ref } from 'vue'
import PillButton from '@/components/ui/PillButton.vue'

const MAX_LENGTH = 2000

const props = defineProps<{
  modelValue: string
  sending: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  send: []
}>()

const canSend = computed(() => props.modelValue.trim().length > 0 && !props.sending)
const inputEl = ref<HTMLTextAreaElement | null>(null)

/** 送出成功後由父層呼叫，把焦點放回輸入框。 */
function focus(): void {
  inputEl.value?.focus()
}

defineExpose({ focus })

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}

/**
 * Enter 送出、Shift+Enter 換行。
 * 組字中（IME 選字）的 Enter 不送出：isComposing，以及部分瀏覽器回報的 keyCode 229。
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || event.shiftKey) return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (canSend.value) emit('send')
}
</script>

<template>
  <form class="composer" @submit.prevent="canSend && emit('send')">
    <label class="visually-hidden" for="community-chat-input">輸入訊息</label>
    <textarea
      id="community-chat-input"
      class="composer__input"
      :value="modelValue"
      :maxlength="MAX_LENGTH"
      rows="2"
      placeholder="說點什麼…"
      ref="inputEl"
      :readonly="sending"
      @input="onInput"
      @keydown="onKeydown"
    />
    <PillButton type="submit" variant="outline" size="md" :disabled="!canSend" :loading="sending">
      送出
    </PillButton>
  </form>
</template>

<style scoped>
.composer {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding-top: var(--sp-3);
}

.composer__input {
  flex: 1;
  min-width: 0;
  min-height: 52px;
  max-height: 180px;
  padding: 12px 14px;
  border: 1px solid var(--line-strong);
  border-radius: var(--r-md);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-input);
  line-height: var(--lh-body);
  resize: vertical;
}

.composer__input:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.composer__input:disabled {
  opacity: 0.6;
}

@media (max-width: 640px) {
  .composer {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
