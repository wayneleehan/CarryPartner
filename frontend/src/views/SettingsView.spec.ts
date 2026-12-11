import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { resetMockDb } from '@/api/mock/db'
import { ApiError } from '@/api/errors'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import SettingsView from './SettingsView.vue'

vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() } }))
vi.mock('@/api/mock/db', () => ({ resetMockDb: vi.fn() }))
vi.mock('@/api/mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/mode')>()),
  isMockMode: vi.fn(() => true),
}))
vi.mock('@/utils/push', () => ({ getPushState: vi.fn().mockResolvedValue('off'), enablePush: vi.fn(), disablePush: vi.fn(), releasePushSubscription: vi.fn() }))
vi.mock('@/api/users', () => ({ listBlocks: vi.fn().mockResolvedValue([]), unblockUser: vi.fn() }))

let wrapper: VueWrapper | undefined
const originalLocation = window.location

function mountView(): VueWrapper {
  const pinia = createPinia()
  setActivePinia(pinia)
  wrapper = mount(SettingsView, {
    global: {
      plugins: [pinia],
      stubs: { RouterLink: true, ChangePasswordForm: true, BlockList: true },
    },
  })
  return wrapper
}

describe('SettingsView', () => {
  const reload = vi.fn()

  beforeEach(() => {
    vi.mocked(resetMockDb).mockClear()
    reload.mockClear()
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, reload } })
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('resets the mock db and reloads from the demo section', async () => {
    const page = mountView()
    const button = page.findAll('button').find((b) => b.text() === '重設 demo 資料')
    expect(button).toBeDefined()
    await button?.trigger('click')
    expect(resetMockDb).toHaveBeenCalledTimes(1)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('shows the change-password section except in supabase mode', () => {
    expect(mountView().text()).toContain('修改密碼')
    wrapper?.unmount()
    vi.stubEnv('VITE_API_MODE', 'supabase')
    try {
      expect(mountView().text()).not.toContain('修改密碼')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  describe('delete account', () => {
    it('keeps 永久刪除 disabled until the username matches, then deletes and toasts', async () => {
      const page = mountView()
      const auth = useAuthStore()
      auth.setMe({ id: 1, username: 'demo' } as never)
      const del = vi.spyOn(auth, 'deleteAccount').mockResolvedValue()
      await page.findAll('button').find((b) => b.text() === '刪除帳號')?.trigger('click')
      const confirmBtn = () => document.body.querySelector<HTMLButtonElement>('button[type="submit"]')!
      expect(confirmBtn().disabled).toBe(true)
      const input = document.body.querySelector<HTMLInputElement>('#delete-confirm')!
      input.value = 'dem'
      input.dispatchEvent(new Event('input'))
      await flushPromises()
      expect(confirmBtn().disabled).toBe(true)
      input.value = 'demo'
      input.dispatchEvent(new Event('input'))
      await flushPromises()
      expect(confirmBtn().disabled).toBe(false)
      confirmBtn().click()
      await flushPromises()
      expect(del).toHaveBeenCalledWith('demo')
      expect(useToastStore().items.some((t) => t.text === '帳號已刪除')).toBe(true)
    })

    it('shows the server error and stays open when deletion fails', async () => {
      const page = mountView()
      const auth = useAuthStore()
      auth.setMe({ id: 1, username: 'demo' } as never)
      vi.spyOn(auth, 'deleteAccount').mockRejectedValue(new ApiError(429, 'rate_limited', '操作太頻繁，請稍後再試'))
      await page.findAll('button').find((b) => b.text() === '刪除帳號')?.trigger('click')
      const input = document.body.querySelector<HTMLInputElement>('#delete-confirm')!
      input.value = 'demo'
      input.dispatchEvent(new Event('input'))
      await flushPromises()
      document.body.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()
      await flushPromises()
      expect(document.body.textContent).toContain('操作太頻繁')
    })
  })

  it('shows the 檢舉管理 entry only for admins', () => {
    const page = mountView()
    expect(page.html()).not.toContain('/admin/reports')
    useAuthStore().setMe({ id: 1, username: 'demo', is_admin: true } as never)
    return page.vm.$nextTick().then(() => {
      expect(page.html()).toContain('/admin/reports')
    })
  })

  it('shows the 通知 section with a switch', async () => {
    const page = mountView()
    await flushPromises()
    expect(page.text()).toContain('通知')
    expect(page.find('[role="switch"]').exists()).toBe(true)
  })
})
