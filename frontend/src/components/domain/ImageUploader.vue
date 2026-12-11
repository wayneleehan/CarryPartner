<script setup lang="ts">
import { computed, ref } from 'vue'
import { uploadImage } from '@/api/uploads'
import { ApiError } from '@/api/errors'
import { assetUrl } from '@/utils/asset'
import PillButton from '@/components/ui/PillButton.vue'

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    shape?: 'circle' | 'square'
    label: string
  }>(),
  { shape: 'square' },
)

const emit = defineEmits<{ 'update:modelValue': [url: string | null] }>()

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 2 * 1024 * 1024

const inputRef = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const error = ref('')
const preview = computed(() => assetUrl(props.modelValue))

function pick(): void {
  inputRef.value?.click()
}

async function onChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // 允許再次選同一個檔案
  if (!file) return

  if (!ALLOWED_TYPES.includes(file.type) || file.size > MAX_BYTES) {
    error.value = '僅支援 JPG／PNG／WebP，且不超過 2MB'
    return
  }

  error.value = ''
  uploading.value = true
  try {
    const out = await uploadImage(file)
    emit('update:modelValue', out.url)
  } catch (err) {
    error.value = err instanceof ApiError ? err.detail : '上傳失敗，請稍後再試'
  } finally {
    uploading.value = false
  }
}

function remove(): void {
  error.value = ''
  emit('update:modelValue', null)
}
</script>

<template>
  <div class="uploader">
    <span class="uploader-label">{{ label }}</span>
    <div class="uploader-body">
      <div class="uploader-preview" :class="`is-${shape}`">
        <img
          v-if="preview"
          :src="preview"
          alt=""
          class="uploader-img"
          width="96"
          height="96"
          loading="lazy"
          decoding="async"
        />
        <span v-else class="uploader-empty">未設定</span>
      </div>
      <div class="uploader-actions">
        <PillButton size="sm" :loading="uploading" @click="pick">
          {{ preview ? '更換' : '上傳' }}
        </PillButton>
        <PillButton v-if="preview" size="sm" variant="ghost" :disabled="uploading" @click="remove">
          移除
        </PillButton>
      </div>
    </div>
    <input
      ref="inputRef"
      type="file"
      accept="image/jpeg,image/png,image/webp"
      class="uploader-input"
      tabindex="-1"
      :aria-label="label"
      @change="onChange"
    />
    <p class="uploader-hint">JPG／PNG／WebP，2MB 以內</p>
    <p v-if="error" class="uploader-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.uploader {
  display: grid;
  gap: 8px;
}

.uploader-label {
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.uploader-body {
  display: flex;
  align-items: center;
  gap: 16px;
}

/* 預覽固定 96px（不是整欄大方塊） */
.uploader-preview {
  flex: none;
  width: 96px;
  height: 96px;
  overflow: hidden;
  border-radius: var(--r-md);
  background: var(--fill);
  display: grid;
  place-items: center;
}

.uploader-preview.is-circle {
  border-radius: 50%;
}

.uploader-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.uploader-empty {
  font-size: var(--fs-small);
  color: var(--muted);
}

.uploader-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.uploader-input {
  display: none;
}

.uploader-hint {
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--muted);
}

.uploader-error {
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--danger);
}
</style>
