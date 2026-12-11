import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { discoverMock } from '@/api/mock/handlers/discover'
import { invitationsMock } from '@/api/mock/handlers/invitations'
import { useMockSession } from '@/api/mock/testing'
import { ApiError } from '@/api/errors'
import { SKIPPED_KEY } from '@/composables/useMatchDeck'
import { getRecommendations } from '@/api/discover'
import MatchView from './MatchView.vue'

// 以真正的 mock handler 驅動（vitest 預設走 http，這裡改接 mock 層，才能驗證邀請確實被送出／取消）
vi.mock('@/api/discover', () => ({ getRecommendations: vi.fn() }))
vi.mock('@/api/invitations', async () => {
  const { invitationsMock: m } = await import('@/api/mock/handlers/invitations')
  return {
    sendInvitation: (...a: Parameters<typeof m.sendInvitation>) => m.sendInvitation(...a),
    cancelInvitation: (...a: Parameters<typeof m.cancelInvitation>) => m.cancelInvitation(...a),
    listInvitations: (...a: Parameters<typeof m.listInvitations>) => m.listInvitations(...a),
  }
})

let wrapper: VueWrapper | undefined

async function mountView() {
  const page = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/match', name: 'match', component: MatchView },
      { path: '/people', name: 'people', component: page },
      { path: '/users/:id', name: 'user-profile', component: page },
      { path: '/me/profile/edit', name: 'profile-edit', component: page },
    ],
  })
  await router.push('/match')
  await router.isReady()
  wrapper = mount(MatchView, { global: { plugins: [createPinia(), router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

const btn = (w: VueWrapper, label: string) => w.find(`button[aria-label="${label}"]`)
const names = (w: VueWrapper) => w.findAll('.match-card__name').map((n) => n.text())

beforeEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  useMockSession()
  vi.mocked(getRecommendations).mockImplementation((limit) => discoverMock.getRecommendations(limit))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('MatchView', () => {
  it('renders the current card plus the next one, with grouped accessible name', async () => {
    const w = await mountView()
    expect(w.find('h1').text()).toBe('配對')
    const cards = w.findAll('article.match-card')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.attributes('aria-roledescription')).toBe('推薦卡片')
    expect(cards[0]!.attributes('aria-label')).toMatch(/第 1 位，共 \d+ 位/)
    expect(cards[1]!.classes()).toContain('is-next')
    expect(w.text()).toMatch(/\d+ 位推薦/)
  })

  it('shows a skeleton while loading', async () => {
    let release!: (v: Awaited<ReturnType<typeof discoverMock.getRecommendations>>) => void
    vi.mocked(getRecommendations).mockReturnValue(new Promise((res) => (release = res)))
    const w = await mountView()
    expect(w.find('.skel').exists()).toBe(true)
    expect(btn(w, '略過').attributes('disabled')).toBeDefined()
    release([])
    await flushPromises()
    expect(w.find('.skel').exists()).toBe(false)
  })

  it('shows an error state and retries', async () => {
    vi.mocked(getRecommendations).mockRejectedValueOnce(new ApiError(500, 'x', '伺服器錯誤'))
    const w = await mountView()
    expect(w.text()).toContain('載入失敗')
    expect(w.text()).toContain('伺服器錯誤')
    const retry = w.findAll('button').find((b) => b.text() === '重試')!
    await retry.trigger('click')
    await flushPromises()
    expect(w.findAll('article.match-card').length).toBeGreaterThan(0)
  })

  it('skip button skips the card (session-local, no API)', async () => {
    const w = await mountView()
    const [first, second] = names(w)
    const sentBefore = (await invitationsMock.listInvitations({ box: 'sent' })).length
    await btn(w, '略過').trigger('click')
    await flushPromises()
    expect(names(w)[0]).toBe(second)
    expect(names(w)).not.toContain(first)
    expect(JSON.parse(window.sessionStorage.getItem(SKIPPED_KEY)!)).toHaveLength(1)
    expect(await invitationsMock.listInvitations({ box: 'sent' })).toHaveLength(sentBefore)
    expect(w.text()).toContain('已略過')
  })

  it('♥ sends an invitation immediately, undo bar appears, undo cancels it', async () => {
    const w = await mountView()
    const [first] = names(w)
    const before = (await invitationsMock.listInvitations({ box: 'sent' })).length
    await btn(w, '送出交流邀請').trigger('click')
    await flushPromises()

    const sent = await invitationsMock.listInvitations({ box: 'sent' })
    expect(sent).toHaveLength(before + 1)
    expect(sent.some((i) => i.receiver.nickname === first)).toBe(true)
    expect(names(w)).not.toContain(first)
    expect(w.find('[role="status"]').text()).toContain(`已邀請 ${first}`)

    await w.find('.undo__btn').trigger('click')
    await flushPromises()
    expect(await invitationsMock.listInvitations({ box: 'sent' })).toHaveLength(before)
    expect(names(w)[0]).toBe(first)
    expect(w.find('.undo').exists()).toBe(false)
  })

  it('undo bar disappears after 5 seconds', async () => {
    const w = await mountView()
    vi.useFakeTimers()
    await btn(w, '送出交流邀請').trigger('click')
    await flushPromises()
    expect(w.find('.undo').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(5001)
    expect(w.find('.undo').exists()).toBe(false)
  })

  it('keyboard: ArrowLeft skips, ArrowRight invites, z undoes, ArrowUp opens details', async () => {
    const w = await mountView()
    const [a, b] = names(w)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await flushPromises()
    expect(names(w)[0]).toBe(b)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    await flushPromises()
    expect(w.find('.undo').exists()).toBe(true)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }))
    await flushPromises()
    expect(names(w)[0]).toBe(b)
    expect(names(w)).not.toContain(a)

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }))
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('info button opens the detail sheet; its invite button sends and closes the sheet', async () => {
    const w = await mountView()
    const [first] = names(w)
    await btn(w, '查看詳細資料').trigger('click')
    await flushPromises()
    const dialog = document.body.querySelector('[role="dialog"]')!
    expect(dialog.textContent).toContain(first)
    expect(dialog.textContent).toContain('查看完整檔案')
    const invite = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('送出交流邀請'))!
    invite.click()
    await flushPromises()
    expect(document.body.querySelector('[role="dialog"]')).toBeNull()
    const sent = await invitationsMock.listInvitations({ box: 'sent' })
    expect(sent.some((i) => i.receiver.nickname === first)).toBe(true)
  })

  it('ignores keys when another route is active (page kept mounted by out-in transition)', async () => {
    const w = await mountView()
    const router = (w.vm as unknown as { $router: ReturnType<typeof createRouter> }).$router
    await router.push('/people')
    const first = names(w)[0]
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }))
    await flushPromises()
    expect(names(w)[0]).toBe(first)
  })

  it('empty state offers to review skipped people and goes back to the deck', async () => {
    const w = await mountView()
    const total = w.findAll('article.match-card').length > 0 ? Number(w.text().match(/(\d+) 位推薦/)![1]) : 0
    for (let i = 0; i < total; i++) {
      await btn(w, '略過').trigger('click')
      await flushPromises()
    }
    expect(w.text()).toContain('今天先到這裡')
    expect(w.text()).toContain('你已經看完所有推薦。')
    const review = w.findAll('button').find((b) => b.text().includes('再看一次略過的人'))!
    await review.trigger('click')
    await flushPromises()
    expect(w.findAll('article.match-card').length).toBeGreaterThan(0)
  })

  it('shows the one-time coach hint and remembers dismissal', async () => {
    const w = await mountView()
    expect(w.find('.match__coach').text()).toBe('左右滑動，或點下方按鈕')
    document.dispatchEvent(new Event('pointerdown'))
    window.dispatchEvent(new Event('pointerdown'))
    await flushPromises()
    expect(w.find('.match__coach').exists()).toBe(false)
    expect(window.localStorage.getItem('cp.match.coach')).toBe('1')
  })
})
