import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { sendInvitation } from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { Invitation } from '@/api/types'
import InviteDialog from './InviteDialog.vue'

vi.mock('@/api/invitations', () => ({
  sendInvitation: vi.fn(),
}))

const receiver = {
  id: 2,
  username: 'mei',
  nickname: '小美',
  avatar_url: null,
  school: '測試大學',
  department: '資管系',
  grade: '大二' as const,
}

let wrapper: VueWrapper | undefined

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: page },
      { path: '/connections', component: page },
    ],
  })
}

function mountDialog(props: { postId?: number | null } = {}) {
  wrapper = mount(InviteDialog, {
    props: { open: true, receiver, ...props },
    global: { plugins: [makeRouter()] },
    attachTo: document.body,
  })
  return wrapper
}

function submitButton(): HTMLButtonElement {
  const button = document.querySelector<HTMLButtonElement>('form.invite button[type="submit"]')
  if (!button) throw new Error('submit button not found')
  return button
}

function chip(label: string): HTMLButtonElement {
  const found = Array.from(
    document.querySelectorAll<HTMLButtonElement>('form.invite button[aria-pressed]'),
  ).find(
    (b) => b.textContent?.trim() === label,
  )
  if (!found) throw new Error(`chip ${label} not found`)
  return found
}

function setMessage(value: string): void {
  const textarea = document.querySelector<HTMLTextAreaElement>('textarea')
  if (!textarea) throw new Error('textarea not found')
  textarea.value = value
  textarea.dispatchEvent(new Event('input'))
}

beforeEach(() => {
  vi.mocked(sendInvitation).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('InviteDialog', () => {
  it('keeps submit disabled until a purpose is chosen', async () => {
    mountDialog()
    await flushPromises()
    expect(submitButton().disabled).toBe(true)
    chip('技能交流').click()
    await flushPromises()
    expect(submitButton().disabled).toBe(false)
  })

  it('sends the payload with post_id from the post and the chosen purpose', async () => {
    const invitation = { id: 11 } as Invitation
    vi.mocked(sendInvitation).mockResolvedValue(invitation)
    const w = mountDialog({ postId: 9 })

    chip('技能交流').click()
    setMessage('你好')
    await flushPromises()
    submitButton().click()
    await flushPromises()

    expect(sendInvitation).toHaveBeenCalledWith({
      receiver_id: 2,
      purpose: 'skill',
      message: '你好',
      post_id: 9,
    })
    expect(w.emitted('sent')?.[0]).toEqual([invitation])
  })

  it('sends post_id null when opened without a post', async () => {
    vi.mocked(sendInvitation).mockResolvedValue({ id: 1 } as Invitation)
    mountDialog()

    chip('興趣交流').click()
    await flushPromises()
    submitButton().click()
    await flushPromises()

    expect(sendInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ purpose: 'interest', post_id: null }),
    )
  })

  it('shows the reverse-invitation message with a link to the received tab', async () => {
    vi.mocked(sendInvitation).mockRejectedValue(
      new ApiError(409, 'reverse_invitation_pending', '對方已經邀請你，請直接接受'),
    )
    mountDialog()

    chip('課程學習').click()
    await flushPromises()
    submitButton().click()
    await flushPromises()

    const alert = document.querySelector('.invite__error')
    expect(alert?.textContent).toContain('對方已經邀請你')
    const link = alert?.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/connections?tab=received')
  })
})
