<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  PhChatCircleDots,
  PhEnvelopeSimple,
  PhHandshake,
  PhMagnifyingGlass,
  PhX,
} from '@phosphor-icons/vue'
import Avatar from '@/components/ui/Avatar.vue'
import { useAuthStore } from '@/stores/auth'
import { useCountersStore } from '@/stores/counters'
import { useRealtimeStore } from '@/stores/realtime'

// 導覽（redesign-v2 §3.8）：桌機 ≥768px 為頂部浮動深色 pill；手機為頂列（底部 tab 在 MobileTabBar）。
// 搜尋在原地展開輸入（不跳頁），按 Enter 才前往結果頁；邀請與訊息收進頭像選單。
const NAV_ITEMS = [
  { to: '/match', label: '配對' },
  { to: '/forum', label: '論壇' },
  { to: '/communities', label: '社群' },
  { to: '/events', label: '活動' },
] as const

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const realtime = useRealtimeStore()
const counters = useCountersStore()

const accountOpen = ref(false)
const accountRoot = ref<HTMLElement | null>(null)
const avatarBtn = ref<HTMLButtonElement | null>(null)

const searchOpen = ref(false)
const searchText = ref('')
const pillInput = ref<HTMLInputElement | null>(null)
const topbarInput = ref<HTMLInputElement | null>(null)

const pendingInvites = computed(() => counters.counters.pending_invitations)
const unread = computed(() => realtime.unreadTotal)
const accountAlerts = computed(() => pendingInvites.value + unread.value)
// 手機聊天頁（hideTabBar）整個回到聊天本身的頂列，不再疊一條全站頂列
const showTopbar = computed(() => !(auth.isLoggedIn && route.meta.hideTabBar))

function badgeText(n: number): string {
  return n > 99 ? '99+' : String(n)
}

async function openSearch(): Promise<void> {
  accountOpen.value = false
  searchOpen.value = true
  await nextTick()
  // 兩個輸入框只會有一個可見（手機頂列／桌機 pill）
  const el = [pillInput.value, topbarInput.value].find((i) => i && i.offsetParent !== null)
  el?.focus()
}

function closeSearch(): void {
  searchOpen.value = false
  searchText.value = ''
}

function submitSearch(): void {
  const q = searchText.value.trim()
  if (!q) return
  void router.push({ name: 'search', query: { q } })
  closeSearch()
}

function onSearchBlur(): void {
  // 沒打字就失焦＝放棄搜尋，自動收回
  if (!searchText.value.trim()) searchOpen.value = false
}

function onPointerdown(event: PointerEvent): void {
  if (accountOpen.value && accountRoot.value && !accountRoot.value.contains(event.target as Node)) {
    accountOpen.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape') return
  if (searchOpen.value) {
    closeSearch()
    return
  }
  if (!accountOpen.value) return
  accountOpen.value = false
  // 關閉後把焦點還給觸發按鈕
  avatarBtn.value?.focus()
}

async function onLogout(): Promise<void> {
  accountOpen.value = false
  await auth.logout()
}

// 換頁後收起帳號選單與搜尋
watch(
  () => route.path,
  () => {
    accountOpen.value = false
    closeSearch()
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
    <div
      v-if="showTopbar"
      class="topbar"
      :class="{ 'is-immersive': route.meta.immersive, 'is-searching': searchOpen }"
    >
      <RouterLink v-show="!searchOpen" to="/" class="topbar__wordmark">嘎哩伴讀</RouterLink>
      <div class="topbar__actions">
        <template v-if="auth.isLoggedIn">
          <form v-if="searchOpen" class="topbar__search" role="search" @submit.prevent="submitSearch">
            <PhMagnifyingGlass :size="18" aria-hidden="true" />
            <input
              ref="topbarInput"
              v-model="searchText"
              type="search"
              enterkeyhint="search"
              placeholder="搜尋人、文章、社群"
              aria-label="搜尋"
              @blur="onSearchBlur"
            />
          </form>
          <button
            type="button"
            class="topbar__icon"
            :aria-label="searchOpen ? '關閉搜尋' : '搜尋'"
            @pointerdown.prevent
            @click="searchOpen ? closeSearch() : openSearch()"
          >
            <PhX v-if="searchOpen" :size="20" aria-hidden="true" />
            <PhMagnifyingGlass v-else :size="22" aria-hidden="true" />
          </button>
          <RouterLink
            v-show="!searchOpen"
            to="/connections?tab=received"
            class="topbar__icon"
            :aria-label="pendingInvites > 0 ? `邀請（${badgeText(pendingInvites)}）` : '邀請'"
          >
            <PhEnvelopeSimple :size="22" aria-hidden="true" />
            <span v-if="pendingInvites > 0" class="badge" aria-hidden="true">{{ badgeText(pendingInvites) }}</span>
          </RouterLink>
        </template>
        <template v-else>
          <RouterLink to="/login" class="topbar__text-link is-strong">登入</RouterLink>
        </template>
      </div>
    </div>

    <!-- 桌機浮動 pill -->
    <div class="nav-pill" :class="{ 'is-authed': auth.isLoggedIn, 'is-searching': searchOpen }">
      <RouterLink to="/" class="nav-pill__brand" aria-label="嘎哩伴讀首頁">
        <PhHandshake :size="20" weight="duotone" aria-hidden="true" />
        <span>嘎哩伴讀</span>
      </RouterLink>

      <template v-if="auth.isLoggedIn">
        <nav class="nav-pill__nav" aria-label="主要導覽" :aria-hidden="searchOpen ? 'true' : undefined">
          <RouterLink
            v-for="item in NAV_ITEMS"
            :key="item.to"
            :to="item.to"
            class="nav-pill__link"
            active-class="is-current"
            :tabindex="searchOpen ? -1 : undefined"
          >
            {{ item.label }}
          </RouterLink>
        </nav>

        <div class="nav-pill__tools">
          <form class="nav-pill__search" role="search" @submit.prevent="submitSearch">
            <input
              ref="pillInput"
              v-model="searchText"
              type="search"
              placeholder="搜尋人、文章、社群"
              aria-label="搜尋"
              :tabindex="searchOpen ? undefined : -1"
              @blur="onSearchBlur"
            />
            <button
              type="button"
              class="nav-pill__icon"
              :aria-label="searchOpen ? '關閉搜尋' : '搜尋'"
              @pointerdown.prevent
              @click="searchOpen ? closeSearch() : openSearch()"
            >
              <PhX v-if="searchOpen" :size="18" aria-hidden="true" />
              <PhMagnifyingGlass v-else :size="20" aria-hidden="true" />
            </button>
          </form>

          <div ref="accountRoot" class="nav-pill__account">
            <button
              ref="avatarBtn"
              type="button"
              class="nav-pill__avatar-btn"
              :aria-label="accountAlerts > 0 ? `帳號選單（${badgeText(accountAlerts)} 則新通知）` : '帳號選單'"
              aria-controls="account-menu"
              aria-haspopup="menu"
              :aria-expanded="accountOpen ? 'true' : 'false'"
              @click="accountOpen = !accountOpen"
            >
              <Avatar :src="auth.me?.avatar_url ?? null" :name="auth.me?.nickname ?? ''" :size="32" />
              <span v-if="accountAlerts > 0" class="nav-pill__dot" aria-hidden="true" />
            </button>
            <div v-if="accountOpen" id="account-menu" class="account-menu">
              <RouterLink to="/connections?tab=received" class="account-menu__row" @click="accountOpen = false">
                <PhEnvelopeSimple :size="18" aria-hidden="true" />
                <span>邀請</span>
                <span v-if="pendingInvites > 0" class="account-menu__count">{{ badgeText(pendingInvites) }}</span>
              </RouterLink>
              <RouterLink to="/messages" class="account-menu__row" @click="accountOpen = false">
                <PhChatCircleDots :size="18" aria-hidden="true" />
                <span>訊息</span>
                <span v-if="unread > 0" class="account-menu__count">{{ badgeText(unread) }}</span>
              </RouterLink>
              <hr class="account-menu__sep" />
              <RouterLink to="/me" @click="accountOpen = false">我的</RouterLink>
              <RouterLink to="/me/calendar" @click="accountOpen = false">行事曆</RouterLink>
              <RouterLink to="/me/settings" @click="accountOpen = false">設定</RouterLink>
              <button type="button" @click="onLogout">登出</button>
            </div>
          </div>
        </div>
      </template>
      <div v-else class="nav-pill__tools">
        <RouterLink to="/login" class="nav-pill__accent">登入</RouterLink>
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
  padding: 0;
  color: var(--ink);
  background: none;
  border: 0;
  border-radius: var(--r-pill);
  cursor: pointer;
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

.topbar.is-searching .topbar__actions {
  flex: 1 1 auto;
  min-width: 0;
}

.topbar__search {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 40px;
  padding-inline: 14px;
  color: var(--muted);
  background: var(--fill);
  border-radius: var(--r-pill);
}

.topbar__search input {
  flex: 1 1 auto;
  min-width: 0;
  /* 16px 避免 iOS 聚焦時自動放大 */
  font: inherit;
  font-size: 16px;
  color: var(--ink);
  background: none;
  border: 0;
  outline: none;
}

/* 已有自己的關閉鈕，隱藏瀏覽器內建的清除鈕 */
.topbar__search input::-webkit-search-cancel-button,
.nav-pill__search input::-webkit-search-cancel-button {
  display: none;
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

  /* 登入後固定寬度：左邊導覽、右邊搜尋與頭像，中間留白也沒關係 */
  .nav-pill.is-authed {
    width: min(760px, calc(100vw - 32px));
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
    max-width: 420px;
    overflow: hidden;
    transition:
      max-width var(--dur-base) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out);
  }

  /* 搜尋展開時：配對～活動往左收起，讓出打字空間 */
  .nav-pill.is-searching .nav-pill__nav {
    max-width: 0;
    opacity: 0;
    pointer-events: none;
  }

  .nav-pill__search {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    min-width: 0;
  }

  .nav-pill__search input {
    width: 0;
    min-width: 0;
    padding: 0;
    font: inherit;
    font-size: var(--fs-btn);
    color: var(--on-ink);
    background: transparent;
    border: 0;
    border-radius: var(--r-pill);
    outline: none;
    opacity: 0;
    transition:
      width var(--dur-base) var(--ease-out),
      opacity var(--dur-fast) var(--ease-out);
  }

  .nav-pill__search input::placeholder {
    color: color-mix(in srgb, var(--on-ink) 55%, transparent);
  }

  .nav-pill.is-searching .nav-pill__tools,
  .nav-pill.is-searching .nav-pill__search {
    flex: 1 1 auto;
  }

  .nav-pill.is-searching .nav-pill__search input {
    flex: 1 1 auto;
    width: 100%;
    height: 40px;
    padding-inline: 16px;
    background: color-mix(in srgb, var(--on-ink) 12%, transparent);
    opacity: 1;
  }

  .nav-pill__dot {
    position: absolute;
    top: -1px;
    right: -1px;
    width: 10px;
    height: 10px;
    background: var(--unread);
    border: 2px solid var(--ink);
    border-radius: 50%;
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
    gap: 6px;
    min-width: 0;
    margin-left: auto;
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
    padding: 0;
    color: var(--on-ink);
    background: none;
    border: 0;
    border-radius: var(--r-pill);
    cursor: pointer;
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

  .account-menu__row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .account-menu__count {
    min-width: 20px;
    margin-left: auto;
    padding-inline: 6px;
    font-size: var(--fs-xs);
    font-weight: var(--fw-semibold);
    line-height: 20px;
    text-align: center;
    color: var(--surface);
    background: var(--unread);
    border-radius: var(--r-pill);
  }

  .account-menu__sep {
    margin: 4px 8px;
    border: 0;
    border-top: 1px solid var(--line);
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
