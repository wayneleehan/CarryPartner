<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PhCaretRight } from '@phosphor-icons/vue'
import { useAuthStore } from '@/stores/auth'
import { useCountersStore } from '@/stores/counters'
import { useConversationList } from '@/components/messages/useChat'
import ConversationList from '@/components/messages/ConversationList.vue'
import ChatThread from '@/components/messages/ChatThread.vue'
import Emoji from '@/components/ui/Emoji.vue'

const route = useRoute()
const auth = useAuthStore()
const counters = useCountersStore()

const pendingInvites = computed(() => counters.counters.pending_invitations)

const selfId = computed(() => auth.me?.id ?? 0)

/** 路由 /messages/:peerId 的對象；/messages 為 null。 */
const peerId = computed<number | null>(() => {
  const raw = route.params.peerId
  if (typeof raw !== 'string') return null
  const n = Number(raw)
  return Number.isInteger(n) && n > 0 ? n : null
})

const { items, loading, error, ready, reload, clearUnread } = useConversationList(
  () => selfId.value,
  () => peerId.value,
)

const activeConversation = computed(() =>
  peerId.value === null ? null : (items.value.find((c) => c.peer.id === peerId.value) ?? null),
)
</script>

<template>
  <section class="messages container" :class="{ 'is-chat-open': peerId !== null }">
    <h1 class="messages__title">私訊</h1>

    <RouterLink
      v-if="pendingInvites > 0"
      class="messages__invites"
      :to="{ name: 'connections', query: { tab: 'received' } }"
    >
      <span class="messages__invites-count" aria-hidden="true">{{ pendingInvites }}</span>
      <span class="messages__invites-text">{{ pendingInvites }} 則待回覆邀請</span>
      <PhCaretRight :size="18" aria-hidden="true" />
    </RouterLink>

    <div class="messages__panes">
      <div class="messages__list">
        <ConversationList
          :items="items"
          :active-peer-id="peerId"
          :self-id="selfId"
          :loading="loading"
          :error="error"
          @retry="reload"
        />
      </div>

      <div class="messages__thread">
        <ChatThread
          v-if="peerId !== null"
          :key="peerId"
          :peer-id="peerId"
          :self-id="selfId"
          :conversation="activeConversation"
          :list-ready="ready"
          @read="clearUnread"
        />
        <div v-else class="messages__placeholder">
          <span class="messages__blob" aria-hidden="true"><Emoji name="no-messages" :size="44" /></span>
          <p class="messages__placeholder-title">選擇一個對話</p>
          <p class="messages__placeholder-text">從左側列表挑選同學，或到我的連結開始聊天。</p>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
/* 桌機：左列表＋右聊天室，固定高度；手機：列表自然流動，聊天室鋪滿 */
.messages {
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--nav-h) - var(--sp-9));
  min-height: 560px;
  padding-block: 0 var(--sp-4);
}

.messages__title {
  margin: 0 0 var(--sp-3);
  font-family: var(--font-serif);
  font-size: var(--fs-h1);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}

/* 待回覆邀請橫條 */
.messages__invites {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-height: 48px;
  margin-bottom: var(--sp-3);
  padding: var(--sp-2) var(--sp-4);
  border: 1px solid var(--accent-line);
  border-radius: var(--r-lg);
  background: var(--mint-1);
  color: var(--ink);
  text-decoration: none;
  touch-action: manipulation;
  transition: transform var(--dur-press) var(--ease-out);
}

.messages__invites:active {
  transform: scale(0.98);
}

.messages__invites:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
}

.messages__invites-count {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  min-width: 24px;
  height: 24px;
  padding-inline: 6px;
  border-radius: var(--r-pill);
  background: var(--unread);
  color: var(--surface);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
  line-height: 1;
}

.messages__invites-text {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.messages__panes {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 360px minmax(0, 1fr);
  border-radius: var(--r-lg);
  background: var(--surface);
  border: 1px solid var(--line);
  overflow: hidden;
}

.messages__list {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--sp-2);
  border-right: 1px solid var(--line);
}

.messages__thread {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding-inline: var(--sp-5);
}

.messages__placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--sp-2);
  text-align: center;
}

.messages__blob {
  display: grid;
  place-items: center;
  width: 88px;
  height: 88px;
  margin-bottom: var(--sp-2);
  border-radius: var(--r-pill);
  background: var(--mint-1);
}

.messages__placeholder-title {
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.messages__placeholder-text {
  font-size: var(--fs-small);
  color: var(--muted);
}

@media (max-width: 767px) {
  .messages {
    height: auto;
    min-height: 0;
    padding-block: var(--sp-2) 0;
  }

  .messages__panes {
    display: block;
    border: 0;
    border-radius: unset;
    background: transparent;
    overflow: visible;
  }

  .messages__list {
    overflow: visible;
    padding: 0;
    border-right: 0;
  }

  .messages__thread {
    display: none;
  }

  .messages.is-chat-open .messages__list {
    display: none;
  }

  /* 聊天室開啟：鋪滿剩餘高度（T2 的 hideTabBar 已隱藏 topbar 與 tab pill），輸入列貼 safe-area */
  .messages.is-chat-open {
    height: 100dvh;
    padding-block: env(safe-area-inset-top, 0px) 0;
  }

  .messages.is-chat-open .messages__panes {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .messages.is-chat-open .messages__thread {
    display: flex;
    flex: 1;
    padding-inline: 0;
  }

  .messages.is-chat-open .messages__invites {
    display: none;
  }

  /* 聊天室開啟時標題仍保留給螢幕閱讀器，只是視覺上隱藏 */
  .messages.is-chat-open .messages__title {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .messages__placeholder {
    display: none;
  }
}
</style>
