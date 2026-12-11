import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { ConnectionStatus, Invitation, TagRef, UserCard } from '@/api/types'
import { saveUser, unsaveUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import { useToastStore } from '@/stores/toast'
import PersonCard from './PersonCard.vue'
import InviteDialog from './InviteDialog.vue'

vi.mock('@/api/users', () => ({
  saveUser: vi.fn(),
  unsaveUser: vi.fn(),
}))
vi.mock('@/api/invitations', () => ({
  sendInvitation: vi.fn(),
}))

const tag = (id: number, name: string, category: TagRef['category'] = 'skill'): TagRef => ({
  id,
  name,
  category,
})

function makeUser(over: Partial<UserCard> = {}): UserCard {
  return {
    id: 2,
    username: 'mei',
    nickname: '小美',
    avatar_url: null,
    school: '測試大學',
    department: '資管系',
    grade: '大二',
    have_tags: [],
    want_tags: [],
    trait_tags: [],
    need_tags: [],
    collab_modes: [],
    time_slots: [],
    match: null,
    is_saved: false,
    connection_status: 'none',
    ...over,
  }
}

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/users/:id', component: page },
      { path: '/messages/:peerId', component: page },
      { path: '/connections', component: page },
    ],
  })
}

function mountCard(user: UserCard, props: { showReason?: boolean } = {}) {
  return mount(PersonCard, {
    props: { user, ...props },
    global: { plugins: [makeRouter()] },
    attachTo: document.body,
  })
}

function buttonWithText(wrapper: ReturnType<typeof mountCard>, text: string) {
  return wrapper.findAll('button, a').find((el) => el.text().trim() === text)
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(saveUser).mockReset()
  vi.mocked(unsaveUser).mockReset()
})

describe('PersonCard', () => {
  it('shows at most 2 chips (have first) with a +N overflow count', () => {
    const user = makeUser({
      have_tags: [1, 2, 3].map((i) => tag(i, `會${i}`)),
      want_tags: [6, 7].map((i) => tag(i, `想${i}`)),
    })
    const wrapper = mountCard(user)
    expect(wrapper.findAll('.kind-have')).toHaveLength(2)
    expect(wrapper.findAll('.kind-want')).toHaveLength(0)
    expect(wrapper.find('.person-card__more').text()).toBe('+3')

    const wantOnly = mountCard(makeUser({ want_tags: [6, 7, 8].map((i) => tag(i, `想${i}`)) }))
    expect(wantOnly.findAll('.kind-want')).toHaveLength(2)
    expect(wantOnly.find('.person-card__more').text()).toBe('+1')
  })

  it('links the whole card to the profile and caps the photo at 4:5', () => {
    const wrapper = mountCard(makeUser({ avatar_url: '/demo/a.png' }))
    expect(wrapper.find('.person-card__link').attributes('href')).toBe('/users/2')
    const img = wrapper.find('img')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('decoding')).toBe('async')
    expect(img.attributes('width')).toBeDefined()
  })

  it.each<[ConnectionStatus, string]>([
    ['none', '邀請'],
    ['connected', '私訊'],
    ['pending_sent', '已邀請'],
    ['pending_received', '回覆邀請'],
  ])('shows the right invite button for connection_status=%s', (status, label) => {
    const wrapper = mountCard(makeUser({ connection_status: status }))
    expect(buttonWithText(wrapper, label)).toBeDefined()
  })

  it('disables the 已邀請 button and links 回覆邀請 to the received tab', () => {
    const sent = mountCard(makeUser({ connection_status: 'pending_sent' }))
    expect(buttonWithText(sent, '已邀請')?.attributes('disabled')).toBeDefined()

    const received = mountCard(makeUser({ connection_status: 'pending_received' }))
    expect(buttonWithText(received, '回覆邀請')?.attributes('href')).toBe(
      '/connections?tab=received',
    )
  })

  it('shows the recommendation reason and a two-way marker only when asked', () => {
    const reason = '你想學「Python」，而對方擅長「Python」'
    const plain = mountCard(makeUser({ match: { score: 3, two_way: false, reasons: [reason] } }))
    expect(plain.text()).toContain(reason)
    expect(plain.find('.person-card__two-way').exists()).toBe(false)

    const twoWay = mountCard(
      makeUser({ match: { score: 5, two_way: true, reasons: [reason] } }),
    )
    expect(twoWay.find('.person-card__two-way').exists()).toBe(true)

    const hidden = mountCard(
      makeUser({ match: { score: 5, two_way: true, reasons: [reason] } }),
      { showReason: false },
    )
    expect(hidden.text()).not.toContain(reason)
    expect(hidden.find('.person-card__two-way').exists()).toBe(false)
  })

  it('toggles save optimistically and emits changed', async () => {
    vi.mocked(saveUser).mockResolvedValue(undefined)
    const wrapper = mountCard(makeUser())
    await wrapper.find('button[aria-label="收藏"]').trigger('click')
    await flushPromises()
    expect(saveUser).toHaveBeenCalledWith(2)
    expect(wrapper.emitted('changed')?.at(-1)?.[0]).toMatchObject({ is_saved: true })
  })

  it('shows the ApiError detail in the rollback toast when available', async () => {
    vi.mocked(saveUser).mockRejectedValue(new ApiError(400, 'cannot_save_self', '不能收藏自己'))
    const wrapper = mountCard(makeUser())
    await wrapper.find('button[aria-label="收藏"]').trigger('click')
    await flushPromises()
    expect(useToastStore().items.at(-1)?.text).toBe('不能收藏自己')
  })

  it('marks the card pending_received when the invite reveals a reverse invitation', async () => {
    const wrapper = mountCard(makeUser())
    await buttonWithText(wrapper, '邀請')?.trigger('click')
    wrapper.findComponent(InviteDialog).vm.$emit('reversePending')
    await flushPromises()
    expect(wrapper.emitted('changed')?.at(-1)?.[0]).toMatchObject({
      connection_status: 'pending_received',
    })
    expect(buttonWithText(wrapper, '回覆邀請')).toBeDefined()
  })

  it('reverts the save toggle and shows a toast when the request fails', async () => {
    vi.mocked(unsaveUser).mockRejectedValue(new Error('boom'))
    const wrapper = mountCard(makeUser({ is_saved: true }))
    await wrapper.find('button[aria-label="取消收藏"]').trigger('click')
    await flushPromises()
    expect(unsaveUser).toHaveBeenCalledWith(2)
    expect(wrapper.emitted('changed')?.at(-1)?.[0]).toMatchObject({ is_saved: true })
    expect(useToastStore().items.at(-1)).toMatchObject({ kind: 'error' })
  })

  it('opens InviteDialog and marks the card pending_sent after a successful send', async () => {
    const wrapper = mountCard(makeUser())
    expect(wrapper.findComponent(InviteDialog).props('open')).toBe(false)
    await buttonWithText(wrapper, '邀請')?.trigger('click')
    expect(wrapper.findComponent(InviteDialog).props('open')).toBe(true)

    const invitation = { id: 1 } as Invitation
    wrapper.findComponent(InviteDialog).vm.$emit('sent', invitation)
    await flushPromises()

    expect(wrapper.emitted('changed')?.at(-1)?.[0]).toMatchObject({
      connection_status: 'pending_sent',
    })
    expect(buttonWithText(wrapper, '已邀請')).toBeDefined()
  })
})
