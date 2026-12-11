<script setup lang="ts">
import { PhMagnifyingGlass, PhX } from '@phosphor-icons/vue'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
  }>(),
  { placeholder: '搜尋' },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  submit: [value: string]
}>()

function onInput(event: Event): void {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

function onSubmit(): void {
  emit('submit', props.modelValue)
}
</script>

<template>
  <form class="search" role="search" @submit.prevent="onSubmit">
    <PhMagnifyingGlass class="search__icon" :size="20" aria-hidden="true" />
    <input
      class="search__input"
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      :value="modelValue"
      :placeholder="placeholder"
      :aria-label="placeholder"
      @input="onInput"
    />
    <button
      v-if="modelValue"
      type="button"
      class="search__clear"
      aria-label="清除搜尋"
      @click="emit('update:modelValue', '')"
    >
      <PhX :size="14" weight="bold" aria-hidden="true" />
    </button>
  </form>
</template>

<style scoped>
.search {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: var(--btn-h);
  border-radius: var(--r-pill);
  background: var(--fill);
  transition: background-color var(--dur-fast) ease;
}

.search:focus-within {
  background: var(--surface);
  outline: 2px solid var(--ink);
  outline-offset: 1px;
}

.search__icon {
  position: absolute;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--muted);
  pointer-events: none;
}

.search__input {
  width: 100%;
  height: 100%;
  padding: 0 44px 0 44px;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--ink);
  font-size: var(--fs-input);
  outline: none;
  appearance: none;
  -webkit-appearance: none;
}

.search__input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}

.search__input::placeholder {
  color: var(--muted);
  opacity: 1;
}

.search__clear {
  position: absolute;
  right: 4px;
  top: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
  transform: translateY(-50%);
}

.search__clear::after {
  content: '';
  position: absolute;
  inset: -4px;
}

@media (hover: hover) and (pointer: fine) {
  .search__clear:hover {
    background: var(--line);
  }
}
</style>
