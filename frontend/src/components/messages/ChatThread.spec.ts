import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { createPinia, setActivePinia } from 'pinia'
import * as messagesApi from '@/api/messages'
import * as usersApi from '@/api/users'
import { ApiError } from '@/api/errors'
import type { Conversation, Message, Profile } from '@/api/types'
import ChatThread from './ChatThread.vue'
import { linkify } from '@/utils/linkify'

const hub = vi.hoisted(() => ({ handlers: new Map<string, Set<(d: unknown) => void>>() }))

vi.mock('@/stores/realtime', () => ({
  useRealtimeStore: () => ({
    unreadTotal: 0,
    on(type: string, fn: (d: unknown) => void) {
      if (!hub.handlers.has(type)) hub.handlers.set(type, new Set())
      hub.handlers.get(type)!.add(fn)
      return () => {
        hub.handlers.get(type)?.delete(fn)
      }
    },
  }),
}))

vi.mock('@/api/messages', () => ({
  listConversations: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
  markRead: vi.fn(),
  getUnreadCount: vi.fn(),
}))

vi.mock('@/api/users', () => ({
  getProfile: vi.fn(),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
  reportUser: vi.fn(),
}))

const ME = 1
const PEER = 2
const BLOCKED_REASON = '你已封鎖這位同學，解除封鎖後才能傳送訊息'
const NO_LINK_REASON = '你們目前沒有連結，無法傳送訊息'

const peerSummary = {
  id: PEER,
  username: 'mei',
  nickname: '小美',
  avatar_url: null,
  school: '測試大學',
  department: '資管系',
  grade: '大二' as const,
}

function conversation(canSend: boolean): Conversation {
  const last: Message = {
    id: 5,
    sender_id: PEER,
    receiver_id: ME,
    body: 'hi',
    created_at: '2026-12-10T10:00:00',
    read_at: '2026-12-10T10:01:00',
  }
  return { peer: peerSummary, last_message: last, unread_count: 0, can_send: canSend }
}

function profile(overrides: { blocked?: boolean; status?: string } = {}): Profile {
  return {
    ...peerSummary,
    is_blocked_by_me: overrides.blocked ?? false,
    connection: { status: overrides.status ?? 'connected' },
  } as unknown as Profile
}

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/messages', name: 'messages', component: page },
      { path: '/users/:id', name: 'user-profile', component: page },
    ],
  })
}

let wrapper: VueWrapper | undefined

async function mountThread(props: { conversation: Conversation | null; listReady?: boolean }) {
  const router = makeRouter()
  await router.push('/messages')
  wrapper = mount(ChatThread, {
    props: { peerId: PEER, selfId: ME, listReady: true, ...props },
    global: { plugins: [router] },
  })
  return wrapper
}

beforeEach(() => {
  setActivePinia(createPinia())
  hub.handlers.clear()
  vi.clearAllMocks()
  wrapper?.unmount()
  wrapper = undefined
  vi.mocked(messagesApi.listMessages).mockResolvedValue({ items: [], has_more: false })
  vi.mocked(messagesApi.markRead).mockResolvedValue({ total: 0 })
})

describe('ChatThread composer state', () => {
  it('disables the composer with the block reason when the peer is blocked', async () => {
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile({ blocked: true }))
    const w = await mountThread({ conversation: conversation(false) })
    await flushPromises()

    expect(w.find('textarea').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain(BLOCKED_REASON)
    expect(w.text()).not.toContain(NO_LINK_REASON)
  })

  it('enables the composer for a connected, unblocked peer', async () => {
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile())
    const w = await mountThread({ conversation: conversation(true) })
    await flushPromises()

    expect(w.find('textarea').attributes('disabled')).toBeUndefined()
    expect(usersApi.getProfile).toHaveBeenCalledTimes(1)
  })

  it('falls back to the conversation can_send when the block-state profile call fails', async () => {
    vi.mocked(usersApi.getProfile).mockRejectedValue(new ApiError(500, 'boom', '失敗'))
    const w = await mountThread({ conversation: conversation(false) })
    await flushPromises()

    expect(w.find('.thread__empty').exists()).toBe(false)
    expect(w.find('textarea').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain(NO_LINK_REASON)
  })

  it('shows the not-found state when there is no conversation and the profile is 404', async () => {
    vi.mocked(usersApi.getProfile).mockRejectedValue(new ApiError(404, 'user_not_found', '找不到'))
    const w = await mountThread({ conversation: null, listReady: true })
    await flushPromises()

    expect(w.text()).toContain('無法與這位同學對話')
  })

  it('updates the composer immediately after blocking through the menu', async () => {
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile())
    vi.mocked(usersApi.blockUser).mockResolvedValue(undefined)
    const w = await mountThread({ conversation: conversation(true) })
    await flushPromises()
    expect(w.find('textarea').attributes('disabled')).toBeUndefined()

    // 之後重新抓到的 profile 會反映封鎖結果
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile({ blocked: true }))
    w.findComponent({ name: 'UserMenuActions' }).vm.$emit('changed', true)
    await flushPromises()

    expect(w.find('textarea').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain(BLOCKED_REASON)
  })
})

describe('ChatThread rendering', () => {
  it('renders message bodies as text, never as markup', async () => {
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile())
    vi.mocked(messagesApi.listMessages).mockResolvedValue({
      items: [
        {
          id: 7,
          sender_id: PEER,
          receiver_id: ME,
          body: '<img src=x onerror="alert(1)">',
          created_at: '2026-12-10T10:00:00',
          read_at: '2026-12-10T10:00:00',
        },
      ],
      has_more: false,
    })
    const w = await mountThread({ conversation: conversation(true) })
    await flushPromises()

    expect(w.findAll('.msg__bubble img')).toHaveLength(0)
    expect(w.find('.msg__bubble').text()).toContain('<img src=x')
  })

  it('linkify escapes injected tags in the helper itself', () => {
    const out = linkify('<img src=x onerror="alert(1)"> https://example.com/a')
    expect(out).not.toContain('<img')
    expect(out).toContain('&lt;img')
    expect(out).toContain('<a href="https://example.com/a"')
  })

  it('exposes the message list as a polite log', async () => {
    vi.mocked(usersApi.getProfile).mockResolvedValue(profile())
    const w = await mountThread({ conversation: conversation(true) })
    await flushPromises()

    const log = w.find('.thread__messages')
    expect(log.attributes('role')).toBe('log')
    expect(log.attributes('aria-live')).toBe('polite')
    expect(log.attributes('aria-label')).toBe('訊息')
  })
})
