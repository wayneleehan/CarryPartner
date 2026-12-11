<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppHeader from '@/components/layout/AppHeader.vue'
import AppFooter from '@/components/layout/AppFooter.vue'
import MobileTabBar from '@/components/layout/MobileTabBar.vue'
import ToastHost from '@/components/ui/ToastHost.vue'
import { useAuthStore } from '@/stores/auth'
import { useCountersStore } from '@/stores/counters'
import { useRealtimeStore } from '@/stores/realtime'

const COUNTERS_REFRESH_MS = 60_000

const route = useRoute()
const auth = useAuthStore()
const realtime = useRealtimeStore()
const counters = useCountersStore()

// 手機底部 tab bar：只在已登入的站內頁顯示（Landing／登入／註冊不顯示）
// 聊天頁（meta.hideTabBar）不顯示
const showTabBar = computed(
  () => auth.isLoggedIn && !route.meta.guest && !route.meta.hideTabBar,
)
// footer 只給 guest 頁（Landing／登入／註冊）；沉浸式頁面一律不顯示
const showFooter = computed(() => Boolean(route.meta.guest) && !route.meta.immersive)

watch(
  () => auth.isLoggedIn,
  (loggedIn) => {
    if (loggedIn) {
      realtime.connect()
      void counters.refresh()
    } else {
      realtime.disconnect()
      counters.reset()
    }
  },
  { immediate: true },
)

watch(
  () => route.path,
  () => {
    if (auth.isLoggedIn) void counters.refresh()
  },
)

let counterTimer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  counterTimer = setInterval(() => {
    if (auth.isLoggedIn) void counters.refresh()
  }, COUNTERS_REFRESH_MS)
})

onBeforeUnmount(() => {
  if (counterTimer !== null) clearInterval(counterTimer)
  realtime.disconnect()
})
</script>

<template>
  <div class="app-shell">
    <AppHeader />

    <main class="app-main" :class="{ 'has-tabbar': showTabBar, 'is-immersive': route.meta.immersive }">
      <RouterView v-slot="{ Component, route: current }">
        <!-- 同一頁面（matched[0]）內的子分頁切換不整頁轉場 -->
        <Transition name="page" mode="out-in">
          <component :is="Component" :key="current.matched[0]?.path ?? current.path" />
        </Transition>
      </RouterView>
    </main>

    <AppFooter v-if="showFooter" />
    <MobileTabBar v-if="showTabBar" />
    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
}

.app-main {
  flex: 1 0 auto;
  min-width: 0;
}

.app-main.has-tabbar {
  padding-bottom: var(--tabbar-space);
}

/* 桌機：浮動 pill nav 不佔流，內容往下讓出 pill 高度 */
@media (min-width: 768px) {
  .app-main {
    padding-top: calc(var(--nav-h) + 40px);
  }

  .app-main.is-immersive {
    padding-top: calc(var(--nav-h) + 24px);
  }

  .app-main.has-tabbar {
    padding-bottom: 0;
  }
}
</style>

<!-- 頁面轉場作用於子元件根節點，因此不能用 scoped（spec §12.3、§12.6）。只淡入淡出，不位移。 -->
<style>
.page-leave-active {
  transition: opacity var(--dur-press) ease-out;
}

.page-enter-active {
  transition: opacity var(--dur-fast) var(--ease-out);
}

.page-enter-from,
.page-leave-to {
  opacity: 0;
}
</style>
