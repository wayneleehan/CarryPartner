import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { resetMockDb } from '@/api/mock/db'
import SettingsView from './SettingsView.vue'

vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() } }))
vi.mock('@/api/mock/db', () => ({ resetMockDb: vi.fn() }))
vi.mock('@/api/mode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/mode')>()),
  isMockMode: vi.fn(() => true),
}))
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
})
