import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useCountersStore } from '@/stores/counters'
import MessagesView from './MessagesView.vue'

vi.mock('@/components/messages/useChat', async () => {
  const { ref } = await import('vue')
  return {
    useConversationList: () => ({
      items: ref([]),
      loading: ref(false),
      error: ref(false),
      ready: ref(true),
      reload: vi.fn(),
      clearUnread: vi.fn(),
    }),
  }
})

const page = { render: () => null }

async function mountView(pending: number) {
  const pinia = createPinia()
  setActivePinia(pinia)
  useCountersStore().counters.pending_invitations = pending
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/messages', name: 'messages', component: MessagesView },
      { path: '/messages/:peerId', name: 'chat', component: page },
      { path: '/connections', name: 'connections', component: page },
    ],
  })
  await router.push('/messages')
  await router.isReady()
  const wrapper = mount(MessagesView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return wrapper
}

describe('MessagesView', () => {
  it('shows a pending-invitations bar linking to the received tab', async () => {
    const wrapper = await mountView(3)
    const bar = wrapper.find('.messages__invites')
    expect(bar.exists()).toBe(true)
    expect(bar.text()).toContain('3 則待回覆邀請')
    expect(bar.attributes('href')).toBe('/connections?tab=received')
  })

  it('hides the bar when nothing is pending', async () => {
    const wrapper = await mountView(0)
    expect(wrapper.find('.messages__invites').exists()).toBe(false)
  })
})
