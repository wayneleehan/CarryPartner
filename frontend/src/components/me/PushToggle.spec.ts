import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/errors'
import { useToastStore } from '@/stores/toast'
import { disablePush, enablePush, getPushState, type PushState } from '@/utils/push'
import PushToggle from './PushToggle.vue'

vi.mock('@/utils/push', () => ({ getPushState: vi.fn(), enablePush: vi.fn(), disablePush: vi.fn() }))

let wrapper: VueWrapper | undefined
async function mountWith(state: PushState): Promise<VueWrapper> {
  vi.mocked(getPushState).mockResolvedValue(state)
  const pinia = createPinia()
  setActivePinia(pinia)
  wrapper = mount(PushToggle, { global: { plugins: [pinia] } })
  await flushPromises()
  return wrapper
}
const sw = (w: VueWrapper) => w.find('[role="switch"]')

beforeEach(() => {
  vi.mocked(enablePush).mockReset()
  vi.mocked(disablePush).mockReset()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

describe('PushToggle', () => {
  it('不支援：顯示說明、沒有開關', async () => {
    const w = await mountWith('unsupported')
    expect(w.find('[data-testid="push-unsupported"]').exists()).toBe(true)
    expect(sw(w).exists()).toBe(false)
  })

  it('iOS 非主畫面：提示要先加入主畫面、沒有開關', async () => {
    const w = await mountWith('ios-needs-install')
    expect(w.get('[data-testid="push-ios"]').text()).toContain('要先加入主畫面才能收到通知')
    expect(sw(w).exists()).toBe(false)
  })

  it('權限被拒：說明如何重新開啟、沒有開關', async () => {
    const w = await mountWith('denied')
    expect(w.get('[data-testid="push-denied"]').text()).toContain('網站設定')
    expect(sw(w).exists()).toBe(false)
  })

  it('關閉狀態：aria-checked=false 且文字為「已關閉」；點擊開啟', async () => {
    vi.mocked(enablePush).mockResolvedValue('on')
    const w = await mountWith('off')
    expect(sw(w).attributes('aria-checked')).toBe('false')
    expect(sw(w).text()).toContain('已關閉')
    await sw(w).trigger('click')
    await flushPromises()
    expect(enablePush).toHaveBeenCalledTimes(1)
    expect(sw(w).attributes('aria-checked')).toBe('true')
    expect(sw(w).text()).toContain('已開啟')
    expect(useToastStore().items.some((t) => t.text === '已開啟通知')).toBe(true)
  })

  it('開啟狀態：點擊關閉', async () => {
    vi.mocked(disablePush).mockResolvedValue('off')
    const w = await mountWith('on')
    expect(sw(w).attributes('aria-checked')).toBe('true')
    await sw(w).trigger('click')
    await flushPromises()
    expect(disablePush).toHaveBeenCalledTimes(1)
    expect(sw(w).attributes('aria-checked')).toBe('false')
  })

  it('開啟時使用者拒絕權限 → 變成 denied 並顯示說明', async () => {
    vi.mocked(enablePush).mockResolvedValue('denied')
    const w = await mountWith('off')
    await sw(w).trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="push-denied"]').exists()).toBe(true)
    expect(sw(w).exists()).toBe(false)
  })

  it('API 失敗：狀態不變並顯示錯誤 toast', async () => {
    vi.mocked(enablePush).mockRejectedValue(new ApiError(429, 'rate_limited', '操作太頻繁，請稍後再試'))
    const w = await mountWith('off')
    await sw(w).trigger('click')
    await flushPromises()
    expect(sw(w).attributes('aria-checked')).toBe('false')
    expect(useToastStore().items.some((t) => t.text.includes('操作太頻繁'))).toBe(true)
  })
})
