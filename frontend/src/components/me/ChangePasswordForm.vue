<script setup lang="ts">
import { reactive, ref } from 'vue'
import { changePassword } from '@/api/auth'
import { ApiError } from '@/api/errors'
import { confirmError, passwordError } from '@/components/auth/rules'
import { useToastStore } from '@/stores/toast'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'

// 修改密碼（spec §7.1）。忘記密碼流程不在此處（v1 未實作）。
const toast = useToastStore()

const current = ref('')
const next = ref('')
const confirm = ref('')
const submitting = ref(false)
const errors = reactive({ current: '', next: '', confirm: '' })

function validate(): boolean {
  errors.current = current.value ? '' : '請輸入目前密碼'
  errors.next = passwordError(next.value)
  errors.confirm = confirmError(next.value, confirm.value)
  return !errors.current && !errors.next && !errors.confirm
}

async function onSubmit(): Promise<void> {
  if (submitting.value || !validate()) return
  submitting.value = true
  try {
    await changePassword({ current_password: current.value, new_password: next.value })
    current.value = ''
    next.value = ''
    confirm.value = ''
    toast.push({ text: '密碼已更新', kind: 'success' })
  } catch (e) {
    if (e instanceof ApiError && e.code === 'wrong_password') {
      errors.current = '目前密碼不正確'
    } else if (e instanceof ApiError && e.code === 'weak_password') {
      errors.next = e.detail
    } else {
      toast.push({ text: e instanceof ApiError ? e.detail : '修改失敗，請稍後再試', kind: 'error' })
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <form class="password-form" novalidate @submit.prevent="onSubmit">
    <TextField
      v-model="current"
      label="目前密碼"
      type="password"
      autocomplete="current-password"
      required
      :error="errors.current"
    />
    <TextField
      v-model="next"
      label="新密碼"
      type="password"
      autocomplete="new-password"
      required
      hint="8–72 字，需同時包含英文字母與數字"
      :error="errors.next"
    />
    <TextField
      v-model="confirm"
      label="確認新密碼"
      type="password"
      autocomplete="new-password"
      required
      :error="errors.confirm"
    />
    <div>
      <PillButton type="submit" variant="solid" :loading="submitting">更新密碼</PillButton>
    </div>
  </form>
</template>

<style scoped>
.password-form {
  display: grid;
  gap: 20px;
  max-width: 520px;
}
</style>
