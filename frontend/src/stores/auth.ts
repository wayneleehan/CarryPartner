// 認證 store（spec §12.7）。setup 寫法：setUnauthorizedHandler 在 store 初始化時註冊。
// 模組循環規則：不在模組頂層呼叫 useAuthStore 或讀取 router；router 只在函式／callback 內使用。
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as authApi from '@/api/auth'
import { getToken, setToken, setUnauthorizedHandler } from '@/api/http'
import type { LoginIn, Me, TokenOut } from '@/api/types'
import router from '@/router'
import { releasePushSubscription } from '@/utils/push'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(getToken())
  const me = ref<Me | null>(null)
  const isLoggedIn = computed(() => token.value !== null)

  function clearSession(): void {
    setToken(null)
    token.value = null
    me.value = null
  }

  function saveSession(out: TokenOut): void {
    setToken(out.access_token)
    token.value = out.access_token
    me.value = out.user
  }

  function setMe(m: Me): void {
    me.value = m
  }

  async function login(b: LoginIn): Promise<void> {
    saveSession(await authApi.login(b))
  }

  async function loadMe(): Promise<void> {
    me.value = await authApi.fetchMe()
  }

  async function logout(): Promise<void> {
    await releasePushSubscription() // 需在 session 失效前刪後端紀錄；內部吞錯
    try {
      await authApi.logout()
    } catch {
      // 忽略：本機仍要清除登入狀態
    }
    clearSession()
    await router.push('/login')
  }

  /** 永久刪除帳號：成功後清除登入狀態並回登入頁。 */
  async function deleteAccount(confirm: string): Promise<void> {
    await releasePushSubscription()
    await authApi.deleteAccount(confirm)
    clearSession()
    await router.push('/login')
  }

  // 401：清 token、導向登入頁並帶回目前路徑；訪客頁（登入、註冊…）不導向，避免登入失敗時自我循環。
  setUnauthorizedHandler(() => {
    clearSession()
    const current = router.currentRoute.value
    if (current.meta.guest) return
    void router.push({ path: '/login', query: { redirect: current.fullPath } })
  })

  return { token, me, isLoggedIn, setMe, login, loadMe, logout, deleteAccount }
})
