<script setup lang="ts">
import { computed, useId } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    label: string
    error?: string
    hint?: string
    maxlength?: number
    required?: boolean
    type?: string
    placeholder?: string
    autocomplete?: string
    disabled?: boolean
    id?: string
    name?: string
  }>(),
  { type: 'text' },
)

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const uid = useId()
const inputId = computed(() => props.id ?? `${uid}-input`)
const hintId = computed(() => `${inputId.value}-hint`)
const errorId = computed(() => `${inputId.value}-error`)
const describedBy = computed(() => {
  if (props.error) return errorId.value
  if (props.hint) return hintId.value
  return undefined
})

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}
</script>

<template>
  <div class="field" :class="{ 'is-error': !!error, 'is-disabled': disabled }">
    <label class="field__label" :for="inputId">
      {{ label }}<span v-if="required" class="field__req" aria-hidden="true"> *</span>
    </label>
    <input
      :id="inputId"
      class="field__input"
      :name="name"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :required="required"
      :disabled="disabled"
      :autocomplete="autocomplete"
      :aria-invalid="error ? 'true' : undefined"
      :aria-describedby="describedBy"
      @input="onInput"
    />
    <div v-if="error || hint || maxlength" class="field__meta">
      <p v-if="error" :id="errorId" class="field__error">{{ error }}</p>
      <p v-else-if="hint" :id="hintId" class="field__hint">{{ hint }}</p>
      <span v-if="maxlength" class="field__count">{{ modelValue.length }}/{{ maxlength }}</span>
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

.field__input {
  height: var(--input-h);
  padding: 0 16px;
  width: 100%;
  border: 1px solid var(--line-strong);
  border-radius: var(--r-md);
  background: var(--surface);
  color: var(--ink);
  font-size: var(--fs-input);
  transition: border-color var(--dur-fast) ease;
  line-height: var(--lh-tight);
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
  justify-content: space-between;
  align-items: baseline;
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

.field__count {
  margin-left: auto;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
</style>
