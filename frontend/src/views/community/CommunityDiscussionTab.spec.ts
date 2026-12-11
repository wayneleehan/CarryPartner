import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { listCommunityMessages, sendCommunityMessage } from '@/api/communityContent'
import type { CommunityDetail, CommunityMessage } from '@/api/types'
import { CommunityKey, type CommunityContext } from '@/composables/useCommunityContext'
import { useRealtimeStore } from '@/stores/realtime'
import CommunityDiscussionTab from './CommunityDiscussionTab.vue'

vi.mock('@/api/communityContent', () => ({
  listCommunityMessages: vi.fn(),
  sendCommunityMessage: vi.fn(),
}))

const me = {
  id: 1,
  username: 'me',
  nickname: '我',
  avatar_url: null,
  school: '',
  department: '',
  grade: '' as const,
}

function makeMessage(id: number, body: string, senderId = 2): CommunityMessage {
  return {
    id,
    community_id: 3,
    sender: { ...me, id: senderId, nickname: `成員${senderId}` },
    body,
    created_at: '2026-12-10T19:00:00',
  }
}

let wrapper: VueWrapper | undefined

async function mountTab() {
  const ctx: CommunityContext = {
    community: ref({ id: 3, my_role: 'member' } as unknown as CommunityDetail),
    reload: vi.fn(async () => {}),
  }
  wrapper = mount(CommunityDiscussionTab, {
    global: { provide: { [CommunityKey as symbol]: ctx } },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  wrapper?.unmount()
  wrapper = undefined
})

describe('CommunityDiscussionTab', () => {
  it('即時訊息依 id 去重，並只接收本社群的訊息', async () => {
    vi.mocked(listCommunityMessages).mockResolvedValue({
      items: [makeMessage(1, '第一則')],
      has_more: false,
    })
    const realtime = useRealtimeStore()
    const onSpy = vi.spyOn(realtime, 'on')

    const w = await mountTab()
    const handler = onSpy.mock.calls.find(([type]) => type === 'community.message')?.[1] as (
      data: { message: CommunityMessage },
    ) => void

    expect(w.findAll('.chat-msg')).toHaveLength(1)

    // 重複的 id 1 不應再次出現；新 id 2 要加入；其他社群的訊息忽略
    handler({ message: makeMessage(1, '第一則') })
    handler({ message: makeMessage(2, '第二則') })
    handler({ message: { ...makeMessage(9, '別的社群'), community_id: 99 } })
    await flushPromises()

    const texts = w.findAll('.chat-text').map((el) => el.text())
    expect(texts).toEqual(['第一則', '第二則'])
  })

  it('Enter 送出；組字中（IME）的 Enter 不送出；Shift+Enter 換行', async () => {
    vi.mocked(listCommunityMessages).mockResolvedValue({ items: [], has_more: false })
    vi.mocked(sendCommunityMessage).mockResolvedValue(makeMessage(5, '你好', 1))

    const w = await mountTab()
    const input = w.find('textarea')

    await input.setValue('你好')
    await input.trigger('keydown', { key: 'Enter', isComposing: true })
    await input.trigger('keydown', { key: 'Enter', keyCode: 229 })
    await input.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(sendCommunityMessage).not.toHaveBeenCalled()

    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(sendCommunityMessage).toHaveBeenCalledWith(3, { body: '你好' })
    expect((w.find('textarea').element as HTMLTextAreaElement).value).toBe('')
  })

  it('非成員只顯示加入提示，不載入訊息', async () => {
    const ctx: CommunityContext = {
      community: ref({ id: 3, my_role: null } as unknown as CommunityDetail),
      reload: vi.fn(async () => {}),
    }
    wrapper = mount(CommunityDiscussionTab, {
      global: { provide: { [CommunityKey as symbol]: ctx } },
    })
    await flushPromises()

    expect(listCommunityMessages).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('加入社群後才能查看')
  })
})
