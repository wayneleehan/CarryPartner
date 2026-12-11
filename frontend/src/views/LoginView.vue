<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { PhGoogleLogo } from '@phosphor-icons/vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import AuthLayout from '@/components/auth/AuthLayout.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'
import { ApiError } from '@/api/errors'
import { apiMode, isMockMode } from '@/api/mode'
import {
  consumeAuthError,
  devPasswordLoginEnabled,
  devSignInWithPassword,
  isSafeRedirect,
  signInWithGoogle,
} from '@/api/supabase/session'
import { getToken } from '@/api/token'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const form = reactive({ login: '', password: '' })
const submitted = ref(false)
const submitting = ref(false)
// supabase 模式只用 Google 登入；密碼表單只在 DEV＋VITE_DEV_PASSWORD_LOGIN 時另外顯示
const isSupabase = apiMode() === 'supabase'
const showPasswordForm = !isSupabase || devPasswordLoginEnabled()
const formError = ref(consumeAuthError() ?? '')
const googleLoading = ref(false)

const loginError = computed(() => (submitted.value && !form.login.trim() ? '請輸入帳號或 Email' : ''))
const passwordError = computed(() => (submitted.value && !form.password ? '請輸入密碼' : ''))
const showDemoHint = isMockMode()

// 只接受站內路徑（以單一 / 開頭，且不是 // 或 /\），避免開放重導向
function redirectTarget(): string {
  const value = route.query.redirect
  if (typeof value !== 'string') return '/match'
  return isSafeRedirect(value) ? value : '/match'
}

async function onGoogle(): Promise<void> {
  formError.value = ''
  googleLoading.value = true
  try {
    await signInWithGoogle(redirectTarget())
  } catch (err) {
    formError.value = err instanceof ApiError ? err.detail : '連線發生問題，請稍後再試'
    googleLoading.value = false
  }
  // 成功時瀏覽器會整頁跳轉到 Google，不需要還原 loading
}

async function signIn(): Promise<void> {
  const login = form.login.trim()
  if (!isSupabase) {
    await auth.login({ login, password: form.password })
    return
  }
  await devSignInWithPassword(login, form.password)
  auth.token = getToken()
  await auth.loadMe()
}

async function onSubmit(): Promise<void> {
  submitted.value = true
  formError.value = ''
  if (loginError.value || passwordError.value) return

  submitting.value = true
  try {
    await signIn()
    await router.push(redirectTarget())
  } catch (err) {
    formError.value = err instanceof ApiError ? err.detail : '連線發生問題，請稍後再試'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout title="登入" :lead="isSupabase ? '使用 Google 帳號登入嘎哩伴讀。' : '使用帳號或 Email 登入嘎哩伴讀。'">
    <template v-if="isSupabase">
      <PillButton
        variant="solid"
        size="lg"
        :loading="googleLoading"
        class="submit google-btn"
        @click="onGoogle"
      >
        <PhGoogleLogo weight="bold" aria-hidden="true" />
        使用 Google 帳號登入
      </PillButton>
      <p v-if="formError && !showPasswordForm" class="form-error" role="alert">{{ formError }}</p>
    </template>

    <form v-if="showPasswordForm" class="auth-form" novalidate @submit.prevent="onSubmit">
      <TextField
        id="login-login"
        v-model="form.login"
        label="帳號或 Email"
        name="login"
        autocomplete="username"
        :error="loginError"
        :disabled="submitting"
      />
      <div class="password-block">
        <TextField
          id="login-password"
          v-model="form.password"
          label="密碼"
          type="password"
          name="password"
          autocomplete="current-password"
          :error="passwordError"
          :disabled="submitting"
        />
        <RouterLink to="/forgot-password" class="text-link">忘記密碼？</RouterLink>
      </div>

      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

      <PillButton type="submit" variant="solid" size="lg" :loading="submitting" class="submit">
        登入
      </PillButton>

      <p v-if="showDemoHint" class="demo-hint">Demo 帳號：demo ／ demo1234</p>
    </form>

    <template v-if="!isSupabase" #footer>
      還沒有帳號？
      <RouterLink to="/register" class="text-link">註冊</RouterLink>
    </template>
  </AuthLayout>
</template>

<style scoped>
.auth-form {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.password-block {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
}

.password-block .text-link {
  align-self: flex-end;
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

.demo-hint {
  padding: var(--sp-2) var(--sp-3);
  border-radius: var(--r-md);
  background: var(--sand-1);
  color: var(--ink);
  font-size: var(--fs-small);
  text-align: center;
}
</style>
