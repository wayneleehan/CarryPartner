<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PhChatCircleDots, PhChatsTeardrop, PhHeart, PhUserCircle, PhUsersThree } from '@phosphor-icons/vue'
import { useRealtimeStore } from '@/stores/realtime'

// 手機底部浮動 pill（redesign-v2 §3.8）；< 768px 才顯示，是否渲染由 App.vue 決定。
const route = useRoute()
const realtime = useRealtimeStore()

const TABS = [
  { to: '/match', label: '配對', icon: PhHeart, prefixes: ['/match'] },
  { to: '/forum', label: '論壇', icon: PhChatsTeardrop, prefixes: ['/forum'] },
  // /events 在手機不佔 tab，歸在「社群」底下
  { to: '/communities', label: '社群', icon: PhUsersThree, prefixes: ['/communities', '/events'] },
  { to: '/messages', label: '訊息', icon: PhChatCircleDots, prefixes: ['/messages'] },
  { to: '/me', label: '我的', icon: PhUserCircle, prefixes: ['/me'] },
] as const

function matches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`)
}

const activeTo = computed(
  () => TABS.find((tab) => tab.prefixes.some((p) => matches(route.path, p)))?.to ?? null,
)

const unreadText = computed(() => (realtime.unreadTotal > 99 ? '99+' : String(realtime.unreadTotal)))
</script>

<template>
  <nav class="tab-bar" aria-label="主要導覽">
    <RouterLink
      v-for="tab in TABS"
      :key="tab.to"
      :to="tab.to"
      class="tab-bar__item"
      :class="{ 'is-active': activeTo === tab.to }"
      :aria-current="activeTo === tab.to ? 'page' : undefined"
    >
      <span class="tab-bar__icon">
        <component :is="tab.icon" :size="22" :weight="activeTo === tab.to ? 'fill' : 'regular'" aria-hidden="true" />
        <span
          v-if="tab.to === '/messages' && realtime.unreadTotal > 0"
          class="tab-bar__badge"
          aria-hidden="true"
        >{{ unreadText }}</span>
      </span>
      <span class="tab-bar__label">{{ tab.label }}</span>
      <span
        v-if="tab.to === '/messages' && realtime.unreadTotal > 0"
        class="visually-hidden"
      >（未讀 {{ realtime.unreadTotal }}）</span>
    </RouterLink>
  </nav>
</template>

<style scoped>
.tab-bar {
  position: fixed;
  left: var(--tabbar-gap);
  right: var(--tabbar-gap);
  bottom: calc(var(--tabbar-gap) + env(safe-area-inset-bottom, 0px));
  z-index: 35;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 2px;
  height: var(--tabbar-h);
  padding: 6px;
  background: var(--ink);
  border-radius: var(--r-pill);
  box-shadow: var(--shadow-3);
}

.tab-bar__item {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-width: 0;
  min-height: 44px;
  font-size: var(--fs-xs);
  font-weight: var(--fw-medium);
  line-height: 1;
  color: color-mix(in srgb, var(--on-ink) 60%, transparent);
  border-radius: var(--r-pill);
  touch-action: manipulation;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  transition:
    background-color var(--dur-fast) var(--ease-out),
    color var(--dur-fast) var(--ease-out),
    transform var(--dur-press) var(--ease-out);
}

.tab-bar__item:active {
  transform: scale(0.94);
}

.tab-bar__item.is-active {
  color: var(--ink);
  font-weight: var(--fw-semibold);
  background: var(--mint-1);
}

.tab-bar__icon {
  position: relative;
  display: inline-flex;
}

.tab-bar__item.is-active .tab-bar__icon {
  animation: tab-bounce var(--dur-base) var(--ease-spring);
}

@keyframes tab-bounce {
  0% {
    transform: scale(0.8);
  }
  60% {
    transform: scale(1.15);
  }
  100% {
    transform: scale(1);
  }
}

.tab-bar__badge {
  position: absolute;
  top: -6px;
  right: -12px;
  min-width: 18px;
  padding-inline: 4px;
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  line-height: 18px;
  text-align: center;
  color: var(--surface);
  background: var(--unread);
  border-radius: var(--r-pill);
}

.tab-bar__label {
  line-height: 1;
}

/* ≥ 768px 不顯示；桌機改用 Header 浮動 pill */
@media (min-width: 768px) {
  .tab-bar {
    display: none;
  }
}
</style>
