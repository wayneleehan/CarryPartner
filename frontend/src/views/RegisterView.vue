<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import AuthLayout from '@/components/auth/AuthLayout.vue'
import {
  confirmError,
  emailError,
  nicknameError,
  NICKNAME_MAX,
  passwordError,
  usernameError,
} from '@/components/auth/rules'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { ApiError } from '@/api/errors'
import { apiMode } from '@/api/mode'
import { useAuthStore } from '@/stores/auth'

type FieldKey = 'username' | 'email' | 'nickname' | 'password' | 'confirm'

const router = useRouter()
// supabase 模式沒有站內註冊：帳號由 Google 登入時建立
if (apiMode() === 'supabase') void router.replace('/login')
const auth = useAuthStore()

const form = reactive<Record<FieldKey, string>>({
  username: '',
  email: '',
  nickname: '',
  password: '',
  confirm: '',
})
// 後端回傳的欄位錯誤（409、422）；使用者改該欄位後清除
const serverErrors = reactive<Partial<Record<FieldKey, string>>>({})
const submitted = ref(false)
const submitting = ref(false)
const formError = ref('')

// 空白只在送出後才提示；有輸入後即時檢查格式
const localErrors = computed<Record<FieldKey, string>>(() => ({
  username: usernameError(form.username),
  email: emailError(form.email),
  nickname: nicknameError(form.nickname),
  password: passwordError(form.password),
  confirm: confirmError(form.password, form.confirm),
}))

function errorFor(key: FieldKey): string {
  if (serverErrors[key]) return serverErrors[key] ?? ''
  if (submitted.value || form[key]) return localErrors.value[key]
  return ''
}

function setField(key: FieldKey, value: string): void {
  form[key] = value
  delete serverErrors[key]
}

function applyServerError(err: unknown): void {
  if (!(err instanceof ApiError)) {
    formError.value = '連線發生問題，請稍後再試'
    return
  }
  switch (err.code) {
    case 'username_taken':
    case 'invalid_username':
      serverErrors.username = err.detail
      break
    case 'email_taken':
      serverErrors.email = err.detail
      break
    case 'weak_password':
      serverErrors.password = err.detail
      break
    default:
      formError.value = err.detail
  }
}

async function onSubmit(): Promise<void> {
  submitted.value = true
  formError.value = ''
  const hasLocalError = (Object.keys(localErrors.value) as FieldKey[]).some(
    (key) => localErrors.value[key],
  )
  if (hasLocalError) return

  submitting.value = true
  try {
    await auth.register({
      username: form.username.trim(),
      email: form.email.trim(),
      password: form.password,
      nickname: form.nickname.trim(),
    })
    await router.push('/me/profile/edit?onboarding=1')
  } catch (err) {
    applyServerError(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout title="註冊" lead="建立帳號，接著填寫 Profile，找到合適的學伴。">
    <form class="auth-form" novalidate @submit.prevent="onSubmit">
      <TextField
        id="register-username"
        :model-value="form.username"
        label="帳號"
        name="username"
        autocomplete="username"
        required
        :maxlength="30"
        hint="3–30 字，英文字母、數字或底線"
        :error="errorFor('username')"
        :disabled="submitting"
        @update:model-value="setField('username', $event)"
      />
      <TextField
        id="register-email"
        :model-value="form.email"
        label="Email"
        type="email"
        name="email"
        autocomplete="email"
        required
        :error="errorFor('email')"
        :disabled="submitting"
        @update:model-value="setField('email', $event)"
      />
      <TextField
        id="register-nickname"
        :model-value="form.nickname"
        label="暱稱"
        name="nickname"
        autocomplete="nickname"
        required
        :maxlength="NICKNAME_MAX"
        hint="1–30 字"
        :error="errorFor('nickname')"
        :disabled="submitting"
        @update:model-value="setField('nickname', $event)"
      />
      <TextField
        id="register-password"
        :model-value="form.password"
        label="密碼"
        type="password"
        name="password"
        autocomplete="new-password"
        required
        hint="8–72 字，需同時包含英文字母與數字"
        :error="errorFor('password')"
        :disabled="submitting"
        @update:model-value="setField('password', $event)"
      />
      <TextField
        id="register-confirm"
        :model-value="form.confirm"
        label="確認密碼"
        type="password"
        name="confirm"
        autocomplete="new-password"
        required
        :error="errorFor('confirm')"
        :disabled="submitting"
        @update:model-value="setField('confirm', $event)"
      />

      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

      <PillButton type="submit" variant="solid" size="lg" :loading="submitting" class="submit">
        註冊
      </PillButton>
    </form>

    <template #footer>
      已經有帳號？
      <RouterLink to="/login" class="text-link">登入</RouterLink>
    </template>
  </AuthLayout>
</template>

<style scoped>
.auth-form {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.text-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--accent-ink);
  font-weight: var(--fw-medium);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.form-error {
  color: var(--danger);
  font-size: var(--fs-small);
}

.submit {
  width: 100%;
}
</style>
