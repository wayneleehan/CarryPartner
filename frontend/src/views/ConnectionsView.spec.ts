import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import {
  acceptInvitation,
  cancelInvitation,
  declineInvitation,
  listConnections,
  listInvitations,
  removeConnection,
} from '@/api/invitations'
import { getCounters } from '@/api/calendar'
import type { Connection, Invitation, UserSummary } from '@/api/types'
import ConnectionsView from './ConnectionsView.vue'

vi.mock('@/api/invitations', () => ({
  sendInvitation: vi.fn(),
  listInvitations: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  cancelInvitation: vi.fn(),
  listConnections: vi.fn(),
  removeConnection: vi.fn(),
}))

vi.mock('@/api/calendar', () => ({
  getCounters: vi.fn(),
}))

const mei: UserSummary = {
  id: 2,
  username: 'mei',
  nickname: '小美',
  avatar_url: null,
  school: '測試大學',
  department: '資管系',
  grade: '大二',
}

const ming: UserSummary = { ...mei, id: 3, username: 'ming', nickname: '阿明' }

const receivedInvitation: Invitation = {
  id: 7,
  sender: mei,
  receiver: ming,
  purpose: 'course',
  message: '一起準備期末考吧',
  status: 'pending',
  post_id: null,
  created_at: '2026-12-08T10:00:00',
  responded_at: null,
}

const connection: Connection = {
  id: 1,
  user: ming,
  purpose: 'skill',
  created_at: '2026-12-01T09:00:00',
}

let wrapper: VueWrapper | undefined

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/connections', component: ConnectionsView },
      { path: '/explore', name: 'explore', component: page },
      { path: '/messages/:peerId', name: 'chat', component: page },
      { path: '/users/:id', name: 'user-profile', component: page },
    ],
  })
}

async function mountAt(url: string) {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  wrapper = mount(ConnectionsView, {
    global: { plugins: [createPinia(), router] },
    attachTo: document.body,
  })
  return { wrapper, router }
}

function buttonsWithText(root: ParentNode, text: string): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(
    (b) => b.textContent?.trim() === text,
  )
}

describe('ConnectionsView', () => {
  beforeEach(() => {
    vi.mocked(listConnections).mockReset()
    vi.mocked(listInvitations).mockReset()
    vi.mocked(acceptInvitation).mockReset()
    vi.mocked(declineInvitation).mockReset()
    vi.mocked(cancelInvitation).mockReset()
    vi.mocked(removeConnection).mockReset()
    vi.mocked(getCounters).mockReset()
    vi.mocked(getCounters).mockResolvedValue({
      unread_messages: 0,
      pending_invitations: 0,
      pending_community_invites: 0,
      pending_join_requests: 0,
    })
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    document.body.innerHTML = ''
  })

  it('moves an accepted invitation into the connections list and offers a chat link', async () => {
    vi.mocked(listConnections).mockResolvedValue([])
    vi.mocked(listInvitations).mockImplementation(async (p) =>
      p?.box === 'received' ? [receivedInvitation] : [],
    )
    vi.mocked(acceptInvitation).mockResolvedValue({
      invitation: { ...receivedInvitation, status: 'accepted' },
      connection: { id: 9, user: mei, purpose: 'course', created_at: '2026-12-10T10:00:00' },
    })

    const { wrapper: page } = await mountAt('/connections?tab=received')
    await flushPromises()

    const accept = page.find('button.pill--solid')
    await accept.trigger('click')
    await flushPromises()

    expect(acceptInvitation).toHaveBeenCalledWith(7)
    expect(page.find('.notice').text()).toContain('小美')
    expect(page.find('.notice a').attributes('href')).toBe('/messages/2')
    expect(page.text()).toContain('目前沒有待回覆的邀請')
    expect(getCounters).toHaveBeenCalled()
  })

  it('asks for confirmation before unlinking and removes the row afterwards', async () => {
    vi.mocked(listConnections).mockResolvedValue([connection])
    vi.mocked(listInvitations).mockResolvedValue([])
    vi.mocked(removeConnection).mockResolvedValue(undefined)

    const { wrapper: page } = await mountAt('/connections')
    await flushPromises()

    expect(page.text()).toContain('阿明')
    buttonsWithText(page.element, '解除連結')[0]?.click()
    await flushPromises()

    expect(removeConnection).not.toHaveBeenCalled()

    const confirm = buttonsWithText(document.body, '解除連結').at(-1)
    expect(confirm).toBeDefined()
    confirm?.click()
    await flushPromises()

    expect(removeConnection).toHaveBeenCalledWith(1)
    expect(page.text()).toContain('還沒有連結')
  })
})
