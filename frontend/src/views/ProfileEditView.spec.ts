import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { onBeforeRouteLeave } from 'vue-router'
import { addMyTag, listMyTags, updateProfile } from '@/api/profile'
import { ApiError } from '@/api/errors'
import type { Me, UserTag } from '@/api/types'
import ProfileEditView from './ProfileEditView.vue'

const routeState = vi.hoisted(() => ({
  name: 'profile-edit' as string | undefined,
  query: {} as Record<string, string>,
}))
const routerMock = vi.hoisted(() => ({ push: vi.fn() }))
const authState = vi.hoisted(() => ({
  me: null as Me | null,
  loadMe: vi.fn(),
  setMe: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => routeState,
    useRouter: () => routerMock,
    onBeforeRouteLeave: vi.fn(),
  }
})

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => authState,
}))

vi.mock('@/api/profile', () => ({
  updateProfile: vi.fn(),
  listMyTags: vi.fn(),
  addMyTag: vi.fn(),
  deleteMyTag: vi.fn(),
  updateMyTag: vi.fn(),
  searchTags: vi.fn(),
}))

const fakeMe: Me = {
  id: 1,
  username: 'demo',
  email: 'demo@example.com',
  nickname: '小明',
  avatar_url: null,
  school: '示範大學',
  department: '資訊管理系',
  grade: '大二',
  bio: '',
  collab_modes: [],
  time_slots: [],
  created_at: '2026-01-01T00:00:00',
  profile_completed: false,
  is_admin: false,
}

const haveSkill: UserTag = {
  id: 1,
  tag: { id: 101, name: 'Python', category: 'skill' },
  kind: 'have',
  note: '',
}
const wantNeed: UserTag = {
  id: 2,
  tag: { id: 102, name: '找讀書夥伴', category: 'need' },
  kind: 'want',
  note: '',
}

let wrapper: VueWrapper | undefined

function mountView(): VueWrapper {
  wrapper = mount(ProfileEditView, {
    global: {},
    attachTo: document.body,
  })
  return wrapper
}

function buttonByText(w: VueWrapper, text: string) {
  return w.findAll('button').find((b) => b.text() === text)
}

function bodyButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === text,
  )
}

function nicknameInput(w: VueWrapper) {
  return w.find('input[autocomplete="nickname"]')
}

// 把 onboarding 推進到第四步（第一步已儲存、標籤條件皆滿足）
async function advanceToStep4(w: VueWrapper): Promise<void> {
  await buttonByText(w, '儲存並繼續')!.trigger('click')
  await flushPromises()
  await buttonByText(w, '下一步')!.trigger('click')
  await flushPromises()
  await buttonByText(w, '下一步')!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  routeState.name = 'profile-edit'
  routeState.query = {}
  routerMock.push.mockReset()
  authState.me = { ...fakeMe }
  authState.loadMe.mockReset()
  authState.setMe.mockReset()
  vi.mocked(updateProfile).mockReset()
  vi.mocked(addMyTag).mockReset()
  vi.mocked(listMyTags).mockReset()
  vi.mocked(listMyTags).mockResolvedValue([])
  vi.mocked(onBeforeRouteLeave).mockClear()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('ProfileEditView', () => {
  it('fills the form from the current user and saves basic info and preferences', async () => {
    const saved: Me = { ...fakeMe, nickname: '小華', collab_modes: ['online'] }
    vi.mocked(updateProfile).mockResolvedValue(saved)
    const w = mountView()
    await flushPromises()

    expect((nicknameInput(w).element as HTMLInputElement).value).toBe('小明')
    await nicknameInput(w).setValue('小華')
    await w.findAll('button.chip').find((b) => b.text() === '線上交流')!.trigger('click')
    await buttonByText(w, '儲存基本資料與偏好')!.trigger('click')
    await flushPromises()

    expect(updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ nickname: '小華', collab_modes: ['online'], grade: '大二' }),
    )
    expect(authState.setMe).toHaveBeenCalledWith(saved)
    expect(w.text()).not.toContain('尚未儲存的變更')
  })

  it('blocks saving when the nickname is empty and shows the error under the field', async () => {
    const w = mountView()
    await flushPromises()

    await nicknameInput(w).setValue('   ')
    await buttonByText(w, '儲存基本資料與偏好')!.trigger('click')
    await flushPromises()

    expect(updateProfile).not.toHaveBeenCalled()
    expect(w.text()).toContain('請輸入暱稱')
  })

  it('requires school, department and grade on onboarding step 1', async () => {
    routeState.query = { onboarding: '1' }
    const w = mountView()
    await flushPromises()

    await w.find('input[autocomplete="organization"]').setValue('')
    await buttonByText(w, '儲存並繼續')!.trigger('click')
    await flushPromises()

    expect(updateProfile).not.toHaveBeenCalled()
    expect(w.text()).toContain('請填寫學校')
    expect(w.find('.steps__item.is-current').text()).toContain('基本資料')
  })

  it('will not leave step 2 without at least one non-trait have tag', async () => {
    routeState.query = { onboarding: '1' }
    vi.mocked(updateProfile).mockResolvedValue({ ...fakeMe })
    // 只有個人特質不算數
    vi.mocked(listMyTags).mockResolvedValue([
      { id: 9, tag: { id: 9, name: '細心', category: 'trait' }, kind: 'have', note: '' },
    ])
    const w = mountView()
    await flushPromises()
    await buttonByText(w, '儲存並繼續')!.trigger('click')
    await flushPromises()

    await buttonByText(w, '下一步')!.trigger('click')
    await flushPromises()

    expect(w.text()).toContain('請至少新增 1 個已具備的標籤')
    expect(w.find('.steps__item.is-current').text()).toContain('我會的')
  })

  it('walks through onboarding and finishes at /match once the profile is complete', async () => {
    routeState.query = { onboarding: '1' }
    vi.mocked(updateProfile).mockResolvedValue({ ...fakeMe, profile_completed: true })
    vi.mocked(listMyTags).mockResolvedValue([haveSkill, wantNeed])
    const w = mountView()
    await flushPromises()

    expect(w.find('nav[aria-label="設定步驟"]').exists()).toBe(true)
    expect(w.text()).toContain('建立你的 Profile')

    await advanceToStep4(w)
    expect(w.find('.steps__item.is-current').text()).toContain('偏好')

    await buttonByText(w, '開始配對')!.trigger('click')
    await flushPromises()
    expect(updateProfile).toHaveBeenCalledTimes(2)
    expect(routerMock.push).toHaveBeenCalledWith('/match')
  })

  it('stays on the last step with a message when the profile is still incomplete', async () => {
    routeState.query = { onboarding: '1' }
    vi.mocked(updateProfile).mockResolvedValue({ ...fakeMe, profile_completed: false })
    vi.mocked(listMyTags).mockResolvedValue([haveSkill, wantNeed])
    const w = mountView()
    await flushPromises()
    await advanceToStep4(w)

    await buttonByText(w, '開始配對')!.trigger('click')
    await flushPromises()

    expect(routerMock.push).not.toHaveBeenCalled()
    expect(w.text()).toContain('還有必填項目未完成')
    expect(w.find('.steps__item.is-current').text()).toContain('偏好')
  })

  it('refreshes the auth user after a tag change', async () => {
    vi.mocked(addMyTag).mockResolvedValue({
      id: 3,
      tag: { id: 103, name: 'Java', category: 'skill' },
      kind: 'have',
      note: '',
    })
    const w = mountView()
    await flushPromises()
    expect(authState.loadMe).not.toHaveBeenCalled()

    const java = w.findAll('button').find((b) => b.text().includes('Java'))
    await java!.trigger('click')
    await flushPromises()

    expect(addMyTag).toHaveBeenCalled()
    expect(authState.loadMe).toHaveBeenCalled()
  })

  it('confirms before leaving with unsaved basic info changes', async () => {
    const w = mountView()
    await flushPromises()

    const guard = vi.mocked(onBeforeRouteLeave).mock.calls.at(-1)![0] as () => unknown

    // 沒有變更：直接放行
    expect(guard()).toBe(true)

    await nicknameInput(w).setValue('改過的暱稱')
    const pending = guard() as Promise<boolean>
    await flushPromises()
    expect(document.body.textContent).toContain('尚未儲存')

    bodyButton('離開')!.click()
    await expect(pending).resolves.toBe(true)
  })

  it('stays when the user chooses to remain on the page', async () => {
    const w = mountView()
    await flushPromises()
    const guard = vi.mocked(onBeforeRouteLeave).mock.calls.at(-1)![0] as () => unknown

    await nicknameInput(w).setValue('改過的暱稱')
    const pending = guard() as Promise<boolean>
    await flushPromises()

    bodyButton('留在此頁')!.click()
    await expect(pending).resolves.toBe(false)
  })

  it('warns on beforeunload only while there are unsaved changes', async () => {
    const w = mountView()
    await flushPromises()

    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)

    await nicknameInput(w).setValue('改過的暱稱')
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })

  it('shows an error state with retry when the current user cannot be loaded', async () => {
    authState.me = null
    authState.loadMe.mockRejectedValueOnce(new ApiError(500, 'x', '[mock] 此功能尚未實作'))
    authState.loadMe.mockImplementationOnce(async () => {
      authState.me = { ...fakeMe }
    })
    const w = mountView()
    await flushPromises()

    expect(w.text()).toContain('個人資料載入失敗')
    expect(w.text()).toContain('[mock] 此功能尚未實作')

    await buttonByText(w, '重新載入')!.trigger('click')
    await flushPromises()

    expect(nicknameInput(w).exists()).toBe(true)
    expect(listMyTags).toHaveBeenCalled()
  })
})
