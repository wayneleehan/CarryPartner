import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { apiMode } from './api/mode'
import { useAuthStore } from './stores/auth'
import { registerServiceWorker } from './utils/push'
import './styles/tokens.css'
import './styles/base.css'

async function bootstrap(): Promise<void> {
  const supabase = apiMode() === 'supabase' ? await import('./api/supabase/session') : null
  // 必須在 router 安裝（觸發第一次導覽與 guard）之前完成：PKCE code 交換與 token 同步
  await supabase?.initSupabaseSession()

  void registerServiceWorker()

  createApp(App).use(createPinia()).use(router).mount('#app')

  if (supabase) {
    await router.isReady()
    // me 已由路由 guard 載入；剛登入且資料未完成時改走 onboarding
    const target = supabase.postAuthTarget(supabase.consumeAuthRedirect(), useAuthStore().me)
    if (target) await router.replace(target)
  }
}

void bootstrap()
