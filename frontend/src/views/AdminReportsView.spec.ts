import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { listReports, resolveReport, setUserActive } from '@/api/admin'
import { ApiError } from '@/api/errors'
import type { AdminReport, UserSummary } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import AdminReportsView from './AdminReportsView.vue'

vi.mock('@/api/admin', () => ({ listReports: vi.fn(), resolveReport: vi.fn(), setUserActive: vi.fn() }))

const user = (id: number, nickname: string): UserSummary => ({
  id, username: `u${id}`, nickname, avatar_url: null, school: '政大', department: '資管', grade: '大二',
})
const report = (over: Partial<AdminReport> = {}): AdminReport => ({
  id: 1, status: 'open', reason: 'spam', detail: '一直貼廣告', created_at: '2026-12-10T10:00:00',
  reporter: user(2, '檢舉人'), target: user(3, '被檢舉人'), target_is_active: true, target_report_count: 2,
  resolved_at: null, resolution_note: '', ...over,
})
const page = (items: AdminReport[], total = items.length) => ({ items, total, page: 1, page_size: 10 })

let wrapper: VueWrapper | undefined
function mountView(): VueWrapper {
  setActivePinia(createPinia())
  wrapper = mount(AdminReportsView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
  return wrapper
}
const dialog = (): HTMLElement | null => document.body.querySelector('[role="alertdialog"]')
const btn = (root: ParentNode, text: string): HTMLButtonElement | undefined =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)

beforeEach(() => {
  vi.mocked(listReports).mockReset().mockResolvedValue(page([report()]))
  vi.mocked(resolveReport).mockReset().mockResolvedValue(report({ status: 'dismissed' }))
  vi.mocked(setUserActive).mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('AdminReportsView', () => {
  it('loads open reports and shows reason, people, detail and report count', async () => {
    const v = mountView()
    await flushPromises()
    expect(listReports).toHaveBeenCalledWith({ status: 'open', page: 1, page_size: 10 })
    const text = v.text()
    expect(text).toContain('廣告或垃圾訊息')
    expect(text).toContain('被檢舉人')
    expect(text).toContain('檢舉人')
    expect(text).toContain('一直貼廣告')
    expect(text).toContain('累計被檢舉 2 次')
    expect(v.findAll('button').map((b) => b.text())).toEqual(expect.arrayContaining(['略過', '停用此帳號']))
  })

  it('shows an empty state', async () => {
    vi.mocked(listReports).mockResolvedValue(page([]))
    const v = mountView()
    await flushPromises()
    expect(v.text()).toContain('沒有待處理的檢舉')
  })

  it('shows the error with retry', async () => {
    vi.mocked(listReports).mockRejectedValueOnce(new ApiError(403, 'forbidden', '需要管理員權限'))
    const v = mountView()
    await flushPromises()
    expect(v.text()).toContain('需要管理員權限')
  })

  it('switches to 已處理 and shows result, note and restore for a suspended target', async () => {
    const v = mountView()
    await flushPromises()
    vi.mocked(listReports).mockResolvedValue(
      page([report({ status: 'actioned', target_is_active: false, resolution_note: '重複違規', resolved_at: '2026-12-10T12:00:00' })]),
    )
    await v.findAll('[role="tab"]').find((t) => t.text() === '已處理')!.trigger('click')
    await flushPromises()
    expect(listReports).toHaveBeenLastCalledWith({ status: 'resolved', page: 1, page_size: 10 })
    expect(v.text()).toContain('已停用帳號')
    expect(v.text()).toContain('處理備註：重複違規')
    expect(v.text()).toContain('已停用')
    expect(v.findAll('button').map((b) => b.text())).not.toContain('略過')
    await v.findAll('button').find((b) => b.text() === '恢復帳號')!.trigger('click')
    await flushPromises()
    expect(setUserActive).toHaveBeenCalledWith(3, true)
  })

  it('dismisses with a note after confirming', async () => {
    const v = mountView()
    await flushPromises()
    await v.findAll('button').find((b) => b.text() === '略過')!.trigger('click')
    expect(dialog()?.textContent).toContain('略過這筆檢舉？')
    const note = document.body.querySelector<HTMLTextAreaElement>('#resolve-note')!
    note.value = '  誤報  '
    note.dispatchEvent(new Event('input'))
    await flushPromises()
    vi.mocked(listReports).mockResolvedValue(page([]))
    btn(dialog()!, '確認略過')!.click()
    await flushPromises()
    expect(resolveReport).toHaveBeenCalledWith(1, { action: 'dismiss', note: '誤報' })
    expect(useToastStore().items.some((t) => t.text === '已略過這筆檢舉')).toBe(true)
    expect(dialog()).toBeNull()
    expect(v.text()).toContain('沒有待處理的檢舉')
  })

  it('suspending needs a confirmation dialog and can be cancelled', async () => {
    const v = mountView()
    await flushPromises()
    await v.findAll('button').find((b) => b.text() === '停用此帳號')!.trigger('click')
    expect(dialog()?.textContent).toContain('停用這個帳號？')
    btn(dialog()!, '取消')!.click()
    await flushPromises()
    expect(resolveReport).not.toHaveBeenCalled()
    expect(dialog()).toBeNull()

    await v.findAll('button').find((b) => b.text() === '停用此帳號')!.trigger('click')
    btn(dialog()!, '確認停用')!.click()
    await flushPromises()
    expect(resolveReport).toHaveBeenCalledWith(1, { action: 'suspend', note: '' })
  })

  it('links the target to the profile only while the account is active', async () => {
    const v = mountView()
    await flushPromises()
    expect(v.find('.person-name a').exists()).toBe(true)
    vi.mocked(listReports).mockResolvedValue(page([report({ target_is_active: false })]))
    await v.findAll('[role="tab"]').find((t) => t.text() === '已處理')!.trigger('click')
    await flushPromises()
    expect(v.find('.person-name a').exists()).toBe(false)
    expect(v.find('.person-name').text()).toContain('被檢舉人')
    expect(v.find('.person-name').text()).toContain('已停用')
  })

  it('offers 標記為已處理 (not 停用此帳號) for an open report whose target is already suspended', async () => {
    vi.mocked(listReports).mockResolvedValue(page([report({ target_is_active: false })]))
    const v = mountView()
    await flushPromises()
    const labels = v.findAll('button').map((b) => b.text())
    expect(labels).toEqual(expect.arrayContaining(['略過', '標記為已處理', '恢復帳號']))
    expect(labels).not.toContain('停用此帳號')
    await v.findAll('button').find((b) => b.text() === '標記為已處理')!.trigger('click')
    expect(dialog()?.textContent).toContain('標記為已處理？')
    btn(dialog()!, '確認標記')!.click()
    await flushPromises()
    expect(resolveReport).toHaveBeenCalledWith(1, { action: 'suspend', note: '' })
    expect(useToastStore().items.some((t) => t.text === '已標記為已處理')).toBe(true)
  })

  it('keeps the dialog open and shows the server error when resolving fails', async () => {
    vi.mocked(resolveReport).mockRejectedValue(new ApiError(409, 'report_already_resolved', '這筆檢舉已處理'))
    const v = mountView()
    await flushPromises()
    await v.findAll('button').find((b) => b.text() === '略過')!.trigger('click')
    btn(dialog()!, '確認略過')!.click()
    await flushPromises()
    expect(dialog()?.textContent).toContain('這筆檢舉已處理')
  })

  it('paginates', async () => {
    vi.mocked(listReports).mockResolvedValue(page([report()], 25))
    const v = mountView()
    await flushPromises()
    expect(v.text()).toContain('第 1 / 3 頁')
    await v.findAll('button').find((b) => b.text() === '下一頁')!.trigger('click')
    await flushPromises()
    expect(listReports).toHaveBeenLastCalledWith({ status: 'open', page: 2, page_size: 10 })
  })
})
