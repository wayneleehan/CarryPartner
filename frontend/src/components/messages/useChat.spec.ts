import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import * as api from '@/api/messages'
import type { Message } from '@/api/types'
import { useChat } from './useChat'

const hub = vi.hoisted(() => {
  const handlers = new Map<string, Set<(data: unknown) => void>>()
  return {
    handlers,
    fire(type: string, data: unknown) {
      handlers.get(type)?.forEach((fn) => fn(data))
    },
  }
})

vi.mock('@/stores/realtime', () => ({
  useRealtimeStore: () => ({
    on(type: string, fn: (data: unknown) => void) {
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

const ME = 1
const PEER = 2

function msg(id: number, sender: number, body: string, read: string | null = null): Message {
  return {
    id,
    sender_id: sender,
    receiver_id: sender === ME ? PEER : ME,
    body,
    created_at: '2026-12-10T10:00:00',
    read_at: read,
  }
}

function mountChat() {
  let chat!: ReturnType<typeof useChat>
  const wrapper = mount(
    defineComponent({
      setup() {
        chat = useChat(PEER, { selfId: () => ME })
        return () => h('div')
      },
    }),
  )
  return { wrapper, chat: () => chat }
}

beforeEach(() => {
  setActivePinia(createPinia())
  hub.handlers.clear()
  vi.clearAllMocks()
  vi.mocked(api.markRead).mockResolvedValue({ total: 0 })
})

describe('useChat', () => {
  it('loads the latest page and ignores duplicate dm.new pushes', async () => {
    vi.mocked(api.listMessages).mockResolvedValue({
      items: [msg(1, PEER, 'hi'), msg(2, ME, 'hello', '2026-12-10T10:01:00')],
      has_more: true,
    })
    const { chat } = mountChat()
    await flushPromises()
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([1, 2])
    expect(chat().hasMore.value).toBe(true)

    hub.fire('dm.new', { message: msg(3, PEER, 'new') })
    hub.fire('dm.new', { message: msg(3, PEER, 'new') })
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([1, 2, 3])
  })

  it('marks incoming messages read when the page is visible', async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [msg(1, PEER, 'hi')], has_more: false })
    const onRead = vi.fn()
    let chat!: ReturnType<typeof useChat>
    mount(
      defineComponent({
        setup() {
          chat = useChat(PEER, { selfId: () => ME, onRead })
          return () => h('div')
        },
      }),
    )
    await flushPromises()
    expect(api.markRead).toHaveBeenCalledWith(PEER)
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(chat.items.value[0].msg.read_at).not.toBeNull()
  })

  it('replaces the optimistic message with the server message on success', async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [], has_more: false })
    let resolveSend!: (m: Message) => void
    vi.mocked(api.sendMessage).mockReturnValue(
      new Promise<Message>((resolve) => {
        resolveSend = resolve
      }),
    )
    const { chat } = mountChat()
    await flushPromises()

    const pending = chat().send('  hi there  ')
    expect(chat().items.value).toHaveLength(1)
    expect(chat().items.value[0].msg.id).toBeLessThan(0)
    expect(chat().items.value[0].status).toBe('pending')

    resolveSend(msg(10, ME, 'hi there'))
    await pending
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([10])
    expect(chat().items.value[0].status).toBe('sent')
    expect(api.sendMessage).toHaveBeenCalledWith(PEER, { body: 'hi there' })
  })

  it('does not duplicate when dm.new echoes the message before the POST resolves', async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [], has_more: false })
    let resolveSend!: (m: Message) => void
    vi.mocked(api.sendMessage).mockReturnValue(
      new Promise<Message>((resolve) => {
        resolveSend = resolve
      }),
    )
    const { chat } = mountChat()
    await flushPromises()

    const pending = chat().send('echo')
    hub.fire('dm.new', { message: msg(20, ME, 'echo') })
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([20])

    resolveSend(msg(20, ME, 'echo'))
    await pending
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([20])
  })

  it('marks a failed send and retries it', async () => {
    vi.mocked(api.listMessages).mockResolvedValue({ items: [], has_more: false })
    vi.mocked(api.sendMessage)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(msg(30, ME, 'again'))
    const { chat } = mountChat()
    await flushPromises()

    await chat().send('again')
    const failed = chat().items.value[0]
    expect(failed.status).toBe('failed')

    chat().retry(failed.msg.id)
    await flushPromises()
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([30])
    expect(chat().items.value[0].status).toBe('sent')
  })

  it('resync merges the latest page without duplicating known messages', async () => {
    vi.mocked(api.listMessages)
      .mockResolvedValueOnce({ items: [msg(1, PEER, 'a'), msg(2, PEER, 'b')], has_more: false })
      .mockResolvedValueOnce({ items: [msg(2, PEER, 'b'), msg(3, PEER, 'c')], has_more: false })
    const { chat } = mountChat()
    await flushPromises()

    hub.fire('resync', {})
    await flushPromises()
    expect(chat().items.value.map((i) => i.msg.id)).toEqual([1, 2, 3])
  })
})
