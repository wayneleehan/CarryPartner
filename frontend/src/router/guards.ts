import type { Router } from 'vue-router'
import { ApiError } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'

const SITE_NAME = '嘎哩伴讀'
const SESSION_REJECTED_STATUS = [401, 403]

// 路由守衛（spec §12.2、§12.7）。
// 模組循環規則：這裡頂層只 import，store 一律在 callback 內取得。
export function installGuards(router: Router): void {
  router.beforeEach(async (to) => {
    // 第一行就建立 auth store：setUnauthorizedHandler 在 store setup 時註冊，
    // 必須早於任何 API 呼叫，否則 401 會被默默忽略（plan F08 驗收標準）。
    const auth = useAuthStore()

    if (auth.isLoggedIn && auth.me === null) {
      try {
        await auth.loadMe()
      } catch (error) {
        // 只有明確被拒絕的 token 才登出；網路錯誤（例如 Render 冷啟動）保留 token 繼續導航
        const rejected = error instanceof ApiError && SESSION_REJECTED_STATUS.includes(error.status)
        if (rejected) await auth.logout()
      }
    }

    if (to.meta.auth && !auth.isLoggedIn) {
      return { path: '/login', query: { redirect: to.fullPath } }
    }
    // 管理員頁：前端只做導向，真正的權限由後端（403 forbidden）判斷
    if (to.meta.admin && !auth.me?.is_admin) {
      return { path: '/match' }
    }
    if (to.meta.guest && auth.isLoggedIn) {
      return { path: '/match' }
    }
    return true
  })

  router.afterEach((to) => {
    const title = to.meta.title
    document.title = title ? `${title}｜${SITE_NAME}` : SITE_NAME
  })
}
