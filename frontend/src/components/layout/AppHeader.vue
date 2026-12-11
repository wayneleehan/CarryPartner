<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import {
  PhChatCircleDots,
  PhEnvelopeSimple,
  PhHandshake,
  PhMagnifyingGlass,
} from '@phosphor-icons/vue'
import Avatar from '@/components/ui/Avatar.vue'
import { useAuthStore } from '@/stores/auth'
import { useCountersStore } from '@/stores/counters'
import { useRealtimeStore } from '@/stores/realtime'

// 導覽（redesign-v2 §3.8）：桌機 ≥768px 為頂部浮動深色 pill；手機為頂列（底部 tab 在 MobileTabBar）。
const NAV_ITEMS = [
  { to: '/match', label: '配對' },
  { to: '/forum', label: '論壇' },
  { to: '/communities', label: '社群' },
  { to: '/events', label: '活動' },
] as const

const route = useRoute()
const auth = useAuthStore()
const realtime = useRealtimeStore()
const counters = useCountersStore()

const accountOpen = ref(false)
const accountRoot = ref<HTMLElement | null>(null)
const avatarBtn = ref<HTMLButtonElement | null>(null)

const pendingInvites = computed(() => counters.counters.pending_invitations)
// 手機聊天頁（hideTabBar）整個回到聊天本身的頂列，不再疊一條全站頂列
const showTopbar = computed(() => !(auth.isLoggedIn && route.meta.hideTabBar))

function badgeText(n: number): string {
  return n > 99 ? '99+' : String(n)
}

function onPointerdown(event: PointerEvent): void {
  if (accountOpen.value && accountRoot.value && !accountRoot.value.contains(event.target as Node)) {
    accountOpen.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !accountOpen.value) return
  accountOpen.value = false
  // 關閉後把焦點還給觸發按鈕
  avatarBtn.value?.focus()
}

async function onLogout(): Promise<void> {
  accountOpen.value = false
  await auth.logout()
}

// 換頁後收起帳號選單
watch(
  () => route.path,
  () => {
    accountOpen.value = false
  },
)

onMounted(() => {
  document.addEventListener('pointerdown', onPointerdown)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerdown)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <header class="app-header">
    <!-- 手機頂列 -->
    <div v-if="showTopbar" class="topbar" :class="{ 'is-immersive': route.meta.immersive }">
      <RouterLink to="/" class="topbar__wordmark">嘎哩伴讀</RouterLink>
      <div class="topbar__actions">
        <template v-if="auth.isLoggedIn">
          <RouterLink to="/search" class="topbar__icon" aria-label="搜尋">
            <PhMagnifyingGlass :size="22" aria-hidden="true" />
          </RouterLink>
          <RouterLink
            to="/connections?tab=received"
            class="topbar__icon"
            :aria-label="pendingInvites > 0 ? `邀請（${badgeText(pendingInvites)}）` : '邀請'"
          >
            <PhEnvelopeSimple :size="22" aria-hidden="true" />
            <span v-if="pendingInvites > 0" class="badge" aria-hidden="true">{{ badgeText(pendingInvites) }}</span>
          </RouterLink>
        </template>
        <template v-else>
          <RouterLink to="/login" class="topbar__text-link">登入</RouterLink>
          <RouterLink to="/register" class="topbar__text-link is-strong">註冊</RouterLink>
        </template>
      </div>
    </div>

    <!-- 桌機浮動 pill -->
    <div class="nav-pill">
      <RouterLink to="/" class="nav-pill__brand" aria-label="嘎哩伴讀首頁">
        <PhHandshake :size="20" weight="duotone" aria-hidden="true" />
        <span>嘎哩伴讀</span>
      </RouterLink>

      <template v-if="auth.isLoggedIn">
        <nav class="nav-pill__nav" aria-label="主要導覽">
          <RouterLink
            v-for="item in NAV_ITEMS"
            :key="item.to"
            :to="item.to"
            class="nav-pill__link"
            active-class="is-current"
          >
            {{ item.label }}
          </RouterLink>
        </nav>

        <div class="nav-pill__tools">
          <RouterLink to="/search" class="nav-pill__icon" aria-label="搜尋">
            <PhMagnifyingGlass :size="20" aria-hidden="true" />
          </RouterLink>
          <RouterLink
            to="/connections?tab=received"
            class="nav-pill__icon"
            :aria-label="pendingInvites > 0 ? `邀請（${badgeText(pendingInvites)}）` : '邀請'"
          >
            <PhEnvelopeSimple :size="20" aria-hidden="true" />
            <span v-if="pendingInvites > 0" class="badge" aria-hidden="true">{{ badgeText(pendingInvites) }}</span>
          </RouterLink>
          <RouterLink
            to="/messages"
            class="nav-pill__icon"
            :aria-label="realtime.unreadTotal > 0 ? `訊息（${badgeText(realtime.unreadTotal)}）` : '訊息'"
          >
            <PhChatCircleDots :size="20" aria-hidden="true" />
            <span v-if="realtime.unreadTotal > 0" class="badge" aria-hidden="true">{{ badgeText(realtime.unreadTotal) }}</span>
          </RouterLink>

          <div ref="accountRoot" class="nav-pill__account">
            <button
              ref="avatarBtn"
              type="button"
              class="nav-pill__avatar-btn"
              aria-label="帳號選單"
              aria-controls="account-menu"
              aria-haspopup="menu"
              :aria-expanded="accountOpen ? 'true' : 'false'"
              @click="accountOpen = !accountOpen"
            >
              <Avatar :src="auth.me?.avatar_url ?? null" :name="auth.me?.nickname ?? ''" :size="32" />
            </button>
            <div v-if="accountOpen" id="account-menu" class="account-menu">
              <RouterLink to="/me" @click="accountOpen = false">我的</RouterLink>
              <RouterLink to="/me/calendar" @click="accountOpen = false">行事曆</RouterLink>
              <RouterLink to="/me/settings" @click="accountOpen = false">設定</RouterLink>
              <button type="button" @click="onLogout">登出</button>
            </div>
          </div>
        </div>
      </template>
      <div v-else class="nav-pill__tools">
        <RouterLink to="/login" class="nav-pill__ghost">登入</RouterLink>
        <RouterLink to="/register" class="nav-pill__accent">註冊</RouterLink>
      </div>
    </div>
  </header>
</template>

<style scoped>
.badge {
  position: absolute;
  top: 2px;
  right: 0;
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

/* ===== 手機頂列（< 768px）===== */
.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: calc(var(--topbar-h) + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) var(--page-x) 0;
  background: var(--bg);
}

/* 配對頁：頂列透明，與卡片共用同一畫面 */
.topbar.is-immersive {
  background: transparent;
}

.topbar__wordmark {
  font-size: 16px;
  font-weight: var(--fw-semibold);
  color: var(--ink);
  white-space: nowrap;
}

.topbar__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.topbar__icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  color: var(--ink);
  border-radius: var(--r-pill);
}

.topbar__icon:active {
  background: var(--fill);
}

.topbar__text-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding-inline: 12px;
  font-size: var(--fs-btn);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.topbar__text-link.is-strong {
  font-weight: var(--fw-semibold);
}

.nav-pill {
  display: none;
}

/* ===== 桌機浮動 pill（≥ 768px）===== */
@media (min-width: 768px) {
  .topbar {
    display: none;
  }

  .nav-pill {
    position: fixed;
    top: 16px;
    left: 50%;
    z-index: 40;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 32px);
    height: var(--nav-h);
    padding: 0 8px;
    color: var(--on-ink);
    background: var(--ink);
    border-radius: var(--r-pill);
    box-shadow: var(--shadow-3);
    transform: translateX(-50%);
  }

  .nav-pill__brand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0 12px;
    font-size: 15px;
    font-weight: var(--fw-semibold);
    color: var(--on-ink);
    white-space: nowrap;
  }

  .nav-pill__nav {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .nav-pill__link {
    position: relative;
    display: inline-flex;
    align-items: center;
    height: 40px;
    padding-inline: 14px;
    font-size: var(--fs-btn);
    font-weight: var(--fw-medium);
    color: color-mix(in srgb, var(--on-ink) 75%, transparent);
    white-space: nowrap;
    border-radius: var(--r-pill);
    transition:
      background-color var(--dur-fast) var(--ease-out),
      color var(--dur-fast) var(--ease-out);
  }

  .nav-pill__link.is-current {
    font-weight: var(--fw-semibold);
    color: var(--ink);
    background: var(--mint-1);
  }

  .nav-pill__tools {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: 8px;
  }

  /* 視覺維持 40px，點擊區以偽元素在上下各延伸 2px 達 44px（左右不延伸，避免與相鄰項重疊） */
  .nav-pill__link::after,
  .nav-pill__icon::after,
  .nav-pill__ghost::after,
  .nav-pill__accent::after {
    content: '';
    position: absolute;
    inset: -2px 0;
  }

  /* 頭像按鈕 32px，上下左右各延伸 6px 達 44px */
  .nav-pill__avatar-btn::after {
    content: '';
    position: absolute;
    inset: -6px;
  }

  .nav-pill__icon {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    color: var(--on-ink);
    border-radius: var(--r-pill);
  }

  .nav-pill__ghost,
  .nav-pill__accent {
    position: relative;
    display: inline-flex;
    align-items: center;
    height: 40px;
    padding-inline: 16px;
    font-size: var(--fs-btn);
    font-weight: var(--fw-medium);
    border-radius: var(--r-pill);
    white-space: nowrap;
  }

  .nav-pill__ghost {
    color: var(--on-ink);
  }

  .nav-pill__accent {
    color: var(--ink);
    background: var(--mint-1);
  }

  .nav-pill__account {
    position: relative;
    margin-left: 4px;
  }

  .nav-pill__avatar-btn {
    position: relative;
    display: inline-flex;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    cursor: pointer;
  }

  .account-menu {
    position: absolute;
    top: calc(100% + 16px);
    right: 0;
    z-index: 45;
    display: flex;
    flex-direction: column;
    min-width: 160px;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--r-lg);
    box-shadow: var(--shadow-2);
  }

  .account-menu > a,
  .account-menu > button {
    padding: 10px 12px;
    font-size: var(--fs-btn);
    text-align: left;
    color: var(--ink);
    background: none;
    border: 0;
    border-radius: var(--r-sm);
    cursor: pointer;
  }
}

@media (min-width: 768px) and (hover: hover) and (pointer: fine) {
  .nav-pill__link:not(.is-current):hover {
    color: var(--on-ink);
    background: color-mix(in srgb, var(--on-ink) 12%, transparent);
  }

  .nav-pill__icon:hover,
  .nav-pill__ghost:hover {
    background: color-mix(in srgb, var(--on-ink) 12%, transparent);
  }

  .nav-pill__accent:hover {
    background: var(--mint-2);
  }

  .account-menu > a:hover,
  .account-menu > button:hover {
    background: var(--fill);
  }
}
</style>
