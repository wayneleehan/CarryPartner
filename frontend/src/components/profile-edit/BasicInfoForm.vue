<script setup lang="ts">
import type { Grade } from '@/api/types'
import { GRADES } from '@/constants'
import ImageUploader from '@/components/domain/ImageUploader.vue'
import SelectField from '@/components/ui/SelectField.vue'
import TextArea from '@/components/ui/TextArea.vue'
import TextField from '@/components/ui/TextField.vue'
import {
  BIO_MAX,
  DEPARTMENT_MAX,
  NICKNAME_MAX,
  SCHOOL_MAX,
  type ProfileFormErrors,
  type ProfileFormValue,
} from './profileForm'

const props = defineProps<{
  modelValue: ProfileFormValue
  errors: ProfileFormErrors
}>()

const emit = defineEmits<{ 'update:modelValue': [value: ProfileFormValue] }>()

const gradeOptions = GRADES.map((value) => ({ value, label: value }))

function set<K extends keyof ProfileFormValue>(key: K, value: ProfileFormValue[K]): void {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}
</script>

<template>
  <div class="basic-form">
    <div class="basic-form__avatar">
      <ImageUploader
        :model-value="modelValue.avatar_url"
        shape="circle"
        label="頭像"
        @update:model-value="set('avatar_url', $event)"
      />
    </div>

    <div class="basic-form__grid">
      <TextField
        :model-value="modelValue.nickname"
        label="暱稱"
        placeholder="同學們會看到的名字"
        required
        autocomplete="nickname"
        :maxlength="NICKNAME_MAX"
        :error="errors.nickname"
        @update:model-value="set('nickname', $event)"
      />
      <TextField
        :model-value="modelValue.school"
        label="學校"
        autocomplete="organization"
        :maxlength="SCHOOL_MAX"
        :error="errors.school"
        @update:model-value="set('school', $event)"
      />
      <TextField
        :model-value="modelValue.department"
        label="科系"
        :maxlength="DEPARTMENT_MAX"
        :error="errors.department"
        @update:model-value="set('department', $event)"
      />
      <SelectField
        :model-value="modelValue.grade"
        label="年級"
        placeholder="請選擇年級"
        :options="gradeOptions"
        :error="errors.grade"
        @update:model-value="set('grade', $event as Grade)"
      />
      <TextArea
        class="basic-form__bio"
        :model-value="modelValue.bio"
        label="自我介紹"
        hint="簡單介紹你的學習習慣、想認識什麼樣的同學。"
        :rows="5"
        :maxlength="BIO_MAX"
        :error="errors.bio"
        @update:model-value="set('bio', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.basic-form {
  display: grid;
  gap: var(--sp-6);
  min-width: 0;
}

.basic-form__avatar {
  justify-self: start;
}

.basic-form__grid {
  display: grid;
  gap: var(--sp-4) var(--sp-5);
  grid-template-columns: 1fr;
}

.basic-form__bio {
  grid-column: 1 / -1;
}

@media (min-width: 768px) {
  .basic-form__grid {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
