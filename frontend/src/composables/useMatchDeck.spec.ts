import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { getRecommendations } from '@/api/discover'
import { cancelInvitation, sendInvitation } from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { Invitation, UserCard } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import {
  DEFAULT_INVITE_MESSAGE,
  SKIPPED_KEY,
  UNDO_WINDOW_MS,
  derivePurpose,
  useMatchDeck,
} from './useMatchDeck'

vi.mock('@/api/discover', () => ({ getRecommendations: vi.fn() }))
vi.mock('@/api/invitations', () => ({ sendInvitation: vi.fn(), cancelInvitation: vi.fn() }))

function card(id: number, over: Partial<UserCard> = {}): UserCard {
  return {
    id,
    username: `u${id}`,
    nickname: `同學${id}`,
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

function invitation(id: number): Invitation {
  const u = card(0)
  return {
    id,
    sender: u,
    receiver: u,
    purpose: 'other',
    message: '',
    status: 'pending',
    post_id: null,
    created_at: '2026-12-01T00:00:00',
    responded_at: null,
  }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const mockGet = vi.mocked(getRecommendations)
const mockSend = vi.mocked(sendInvitation)
const mockCancel = vi.mocked(cancelInvitation)

async function setup(list: UserCard[] = [card(1), card(2), card(3)]) {
  mockGet.mockResolvedValue(list)
  const scope = effectScope()
  const deck = scope.run(() => useMatchDeck())!
  await deck.load()
  return { deck, scope }
}

beforeEach(() => {
  vi.useFakeTimers()
  window.sessionStorage.clear()
  mockGet.mockReset()
  mockSend.mockReset()
  mockCancel.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('derivePurpose', () => {
  const tag = (category: UserCard['have_tags'][number]['category']) => ({ id: 1, name: 'x', category })
  it('maps first have/want tag category', () => {
    expect(derivePurpose(card(1, { have_tags: [tag('course')] }))).toBe('course')
    expect(derivePurpose(card(1, { have_tags: [tag('skill')] }))).toBe('skill')
    expect(derivePurpose(card(1, { want_tags: [tag('sport')] }))).toBe('interest')
    expect(derivePurpose(card(1, { want_tags: [tag('language')] }))).toBe('interest')
    expect(derivePurpose(card(1, { have_tags: [tag('trait')] }))).toBe('other')
    expect(derivePurpose(card(1))).toBe('other')
  })
})

describe('useMatchDeck', () => {
  it('loads and filters out non-"none" connection states', async () => {
    const { deck } = await setup([card(1), card(2, { connection_status: 'pending_sent' }), card(3)])
    expect(mockGet).toHaveBeenCalledWith(30)
    expect(deck.queue.value.map((c) => c.id)).toEqual([1, 3])
    expect(deck.current.value?.id).toBe(1)
    expect(deck.next.value?.id).toBe(3)
    expect(deck.total.value).toBe(2)
    expect(deck.position.value).toBe(1)
  })

  it('reports load errors and recovers on retry', async () => {
    mockGet.mockRejectedValueOnce(new ApiError(500, 'x', '伺服器錯誤'))
    const scope = effectScope()
    const deck = scope.run(() => useMatchDeck())!
    await deck.load()
    expect(deck.error.value).toBe('伺服器錯誤')
    expect(deck.loading.value).toBe(false)
    mockGet.mockResolvedValueOnce([card(1)])
    await deck.load()
    expect(deck.error.value).toBeNull()
    expect(deck.current.value?.id).toBe(1)
  })

  it('skip removes the card, persists to sessionStorage, and survives a new deck instance', async () => {
    const { deck } = await setup()
    deck.skip()
    expect(deck.current.value?.id).toBe(2)
    expect(JSON.parse(window.sessionStorage.getItem(SKIPPED_KEY)!)).toEqual([1])
    expect(deck.announcement.value).toBe('已略過 同學1')
    expect(mockSend).not.toHaveBeenCalled()

    const { deck: again } = await setup()
    expect(again.queue.value.map((c) => c.id)).toEqual([2, 3])
  })

  it('reviewSkipped clears skipped and reloads', async () => {
    const { deck } = await setup()
    deck.skip()
    deck.skip()
    deck.skip()
    expect(deck.current.value).toBeNull()
    await deck.reviewSkipped()
    expect(window.sessionStorage.getItem(SKIPPED_KEY)).toBe('[]')
    expect(deck.queue.value).toHaveLength(3)
    expect(mockGet).toHaveBeenCalledTimes(2)
  })

  it('invite sends with default message and derived purpose, removes card optimistically', async () => {
    const tagged = card(1, { have_tags: [{ id: 9, name: '微積分', category: 'course' }] })
    const { deck } = await setup([tagged, card(2)])
    const d = deferred<Invitation>()
    mockSend.mockReturnValue(d.promise)
    deck.invite()
    expect(mockSend).toHaveBeenCalledWith({
      receiver_id: 1,
      purpose: 'course',
      message: DEFAULT_INVITE_MESSAGE,
    })
    expect(deck.current.value?.id).toBe(2) // optimistic: gone before the API answers
    expect(deck.undoState.value?.card.id).toBe(1)
    expect(deck.announcement.value).toBe('已送出邀請給 同學1')
  })

  it('undo window closes after 5 seconds', async () => {
    const { deck } = await setup()
    mockSend.mockResolvedValue(invitation(10))
    deck.invite()
    await vi.advanceTimersByTimeAsync(UNDO_WINDOW_MS - 1)
    expect(deck.undoState.value).not.toBeNull()
    await vi.advanceTimersByTimeAsync(1)
    expect(deck.undoState.value).toBeNull()
    expect(await deck.undo()).toBe(false)
    expect(mockCancel).not.toHaveBeenCalled()
  })

  it('undo cancels the invitation and puts the card back on top', async () => {
    const { deck } = await setup()
    mockSend.mockResolvedValue(invitation(10))
    mockCancel.mockResolvedValue({ ...invitation(10), status: 'cancelled' })
    deck.invite()
    await vi.advanceTimersByTimeAsync(100)
    expect(deck.current.value?.id).toBe(2)
    expect(await deck.undo()).toBe(true)
    expect(mockCancel).toHaveBeenCalledWith(10)
    expect(deck.current.value?.id).toBe(1)
    expect(deck.undoState.value).toBeNull()
    expect(deck.restored.value).toMatchObject({ id: 1, dir: 'right' })
  })

  it('race: undo before send resolves waits for the invitation id, then cancels', async () => {
    const { deck } = await setup()
    const d = deferred<Invitation>()
    mockSend.mockReturnValue(d.promise)
    mockCancel.mockResolvedValue({ ...invitation(77), status: 'cancelled' })
    deck.invite()
    const pending = deck.undo()
    await vi.advanceTimersByTimeAsync(500)
    expect(mockCancel).not.toHaveBeenCalled() // send has not answered yet
    expect(deck.current.value?.id).toBe(2)
    d.resolve(invitation(77))
    expect(await pending).toBe(true)
    expect(mockCancel).toHaveBeenCalledWith(77)
    expect(deck.current.value?.id).toBe(1)
  })

  it('race: undo while send then fails restores quietly with no error toast', async () => {
    const { deck } = await setup()
    const d = deferred<Invitation>()
    mockSend.mockReturnValue(d.promise)
    deck.invite()
    const pending = deck.undo()
    d.reject(new ApiError(500, 'boom', '失敗'))
    expect(await pending).toBe(true)
    expect(mockCancel).not.toHaveBeenCalled()
    expect(deck.current.value?.id).toBe(1)
    expect(useToastStore().items).toHaveLength(0)
  })

  it('a new invite finalizes the previous undo window', async () => {
    const { deck } = await setup()
    mockSend.mockResolvedValueOnce(invitation(10)).mockResolvedValueOnce(invitation(11))
    deck.invite()
    await vi.advanceTimersByTimeAsync(1000)
    deck.invite()
    expect(deck.undoState.value?.card.id).toBe(2)
    mockCancel.mockResolvedValue({ ...invitation(11), status: 'cancelled' })
    await deck.undo()
    expect(mockCancel).toHaveBeenCalledTimes(1)
    expect(mockCancel).toHaveBeenCalledWith(11) // only the latest is undoable
    expect(deck.queue.value.map((c) => c.id)).toEqual([2, 3])
  })

  it('409 invitation_pending / already_connected silently drops the card', async () => {
    const { deck } = await setup()
    mockSend.mockRejectedValue(new ApiError(409, 'invitation_pending', '已送出邀請'))
    deck.invite()
    await vi.advanceTimersByTimeAsync(10)
    expect(deck.current.value?.id).toBe(2)
    expect(useToastStore().items).toHaveLength(0)
    expect(deck.undoState.value).toBeNull()
    expect(deck.restored.value).toBeNull()
  })

  it('409 reverse_invitation_pending drops the card and shows a plain text toast', async () => {
    const { deck } = await setup()
    mockSend.mockRejectedValue(new ApiError(409, 'reverse_invitation_pending', '對方已經邀請你'))
    deck.invite()
    await vi.advanceTimersByTimeAsync(10)
    expect(deck.current.value?.id).toBe(2)
    expect(useToastStore().items.map((t) => t.text)).toEqual(['同學1 已經邀請你，到右上角邀請查看'])
  })

  it('other errors bring the card back to the top with an error toast', async () => {
    const { deck } = await setup()
    mockSend.mockRejectedValue(new ApiError(500, 'server_error', '伺服器忙碌'))
    deck.invite()
    expect(deck.current.value?.id).toBe(2)
    await vi.advanceTimersByTimeAsync(10)
    expect(deck.current.value?.id).toBe(1)
    expect(deck.restored.value).toMatchObject({ id: 1 })
    expect(useToastStore().items.map((t) => t.text)).toEqual(['伺服器忙碌'])
  })

  it('failed cancel keeps the card gone and toasts', async () => {
    const { deck } = await setup()
    mockSend.mockResolvedValue(invitation(10))
    mockCancel.mockRejectedValue(new ApiError(409, 'invitation_not_pending', '這則邀請已經處理過了'))
    deck.invite()
    await vi.advanceTimersByTimeAsync(10)
    expect(await deck.undo()).toBe(false)
    expect(deck.current.value?.id).toBe(2)
    expect(useToastStore().items.map((t) => t.text)).toEqual(['這則邀請已經處理過了'])
  })

  it('disposing the scope clears the undo timer', async () => {
    const { deck, scope } = await setup()
    mockSend.mockResolvedValue(invitation(10))
    deck.invite()
    scope.stop()
    expect(deck.undoState.value).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
