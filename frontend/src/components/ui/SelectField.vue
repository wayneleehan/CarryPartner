<script setup lang="ts">
import { computed, useId } from 'vue'
import { PhCaretDown } from '@phosphor-icons/vue'

const props = defineProps<{
  modelValue: string
  label: string
  options: { value: string; label: string }[]
  error?: string
  hint?: string
  required?: boolean
  placeholder?: string
  disabled?: boolean
  id?: string
  name?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const uid = useId()
const inputId = computed(() => props.id ?? `${uid}-select`)
const hintId = computed(() => `${inputId.value}-hint`)
const errorId = computed(() => `${inputId.value}-error`)
const describedBy = computed(() => {
  if (props.error) return errorId.value
  if (props.hint) return hintId.value
  return undefined
})

function onChange(event: Event): void {
  emit('update:modelValue', (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <div class="field" :class="{ 'is-error': !!error, 'is-disabled': disabled }">
    <label class="field__label" :for="inputId">
      {{ label }}<span v-if="required" class="field__req" aria-hidden="true"> *</span>
    </label>
    <div class="field__select">
      <select
        :id="inputId"
        class="field__input"
        :name="name"
        :value="modelValue"
        :required="required"
        :disabled="disabled"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        @change="onChange"
      >
        <option v-if="placeholder !== undefined" value="" disabled :selected="modelValue === ''">
          {{ placeholder }}
        </option>
        <!-- :selected 讓後來才載入的 options 也能正確反映目前值 -->
        <option
          v-for="opt in options"
          :key="opt.value"
          :value="opt.value"
          :selected="opt.value === modelValue"
        >
          {{ opt.label }}
        </option>
      </select>
      <PhCaretDown class="field__chevron" :size="16" aria-hidden="true" />
    </div>
    <div v-if="error || hint" class="field__meta">
      <p v-if="error" :id="errorId" class="field__error">{{ error }}</p>
      <p v-else-if="hint" :id="hintId" class="field__hint">{{ hint }}</p>
    </div>
  </div>
</template>

<style scoped>
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field__label {
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  line-height: var(--lh-tight);
  color: var(--ink);
}

.field__req {
  color: var(--danger);
}

.field__select {
  position: relative;
}

.field__input {
  appearance: none;
  -webkit-appearance: none;
  height: var(--input-h);
  padding: 0 44px 0 16px;
  width: 100%;
  border: 1px solid var(--line-strong);
  border-radius: var(--r-md);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-input);
  transition: border-color var(--dur-fast) ease;
  line-height: var(--lh-tight);
  cursor: pointer;
}

.field__chevron {
  position: absolute;
  top: 50%;
  right: 16px;
  transform: translateY(-50%);
  pointer-events: none;
  color: var(--ink);
}

.field__input::placeholder {
  color: var(--muted);
  opacity: 1;
}

.field__input:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}

.field__input:disabled {
  background: var(--fill);
  color: var(--grey);
  cursor: not-allowed;
}

.field.is-error .field__input {
  border-color: var(--danger);
}

.field__meta {
  display: flex;
  gap: 12px;
  font-size: var(--fs-xs);
  line-height: var(--lh-tight);
}

.field__error {
  color: var(--danger);
}

.field__hint {
  color: var(--muted);
}

</style>
