import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import EntryEditorModal from './EntryEditorModal.vue'
import { createCalendarEntry, deleteCalendarEntry, updateCalendarEntry } from '@/api/calendar'
import { ApiError } from '@/api/errors'
import { listConnections } from '@/api/invitations'
import type { CalendarItem } from '@/api/types'

vi.mock('@/api/calendar', () => ({
  getCalendar: vi.fn(),
  checkConflicts: vi.fn(),
  createCalendarEntry: vi.fn(),
  updateCalendarEntry: vi.fn(),
  deleteCalendarEntry: vi.fn(),
  listExchanges: vi.fn(),
  createExchange: vi.fn(),
  deleteExchange: vi.fn(),
  getCounters: vi.fn(),
}))

vi.mock('@/api/invitations', () => ({
  sendInvitation: vi.fn(),
  listInvitations: vi.fn(),
  acceptInvitation: vi.fn(),
  declineInvitation: vi.fn(),
  cancelInvitation: vi.fn(),
  listConnections: vi.fn(),
  removeConnection: vi.fn(),
}))

const createMock = vi.mocked(createCalendarEntry)
const updateMock = vi.mocked(updateCalendarEntry)
const deleteMock = vi.mocked(deleteCalendarEntry)
const listConnectionsMock = vi.mocked(listConnections)

let wrapper: VueWrapper | undefined

function entry(overrides: Partial<CalendarItem> = {}): CalendarItem {
  return {
    source: 'entry',
    id: 7,
    title: '初會第三章習題',
    start_at: '2026-12-10T14:00:00',
    end_at: '2026-12-10T16:00:00',
    location: '圖書館',
    online_url: '',
    community: null,
    event_type: null,
    kind: 'study',
    rsvp_status: null,
    is_host: false,
    tags: [],
    partner: null,
    note: '',
    ...overrides,
  }
}

function mountModal(props: { entry?: CalendarItem | null } = {}): VueWrapper {
  wrapper = mount(EntryEditorModal, {
    props: {
      open: true,
      entry: props.entry ?? null,
      defaultDate: '2026-12-10',
    },
    attachTo: document.body,
  })
  return wrapper
}

function field(selector: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const el = document.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(selector)
  if (!el) throw new Error(`missing ${selector}`)
  return el
}

function setValue(selector: string, value: string): void {
  const el = field(selector)
  el.value = value
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'))
}

function button(text: string): HTMLButtonElement {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
  if (!found) throw new Error(`missing button ${text}`)
  return found
}

beforeEach(() => {
  vi.clearAllMocks()
  listConnectionsMock.mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  document.body.style.overflow = ''
})

describe('EntryEditorModal', () => {
  it('blocks saving without a title and does not call the API', async () => {
    mountModal()
    await flushPromises()
    button('儲存').click()
    await flushPromises()
    expect(createMock).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('請輸入行程標題')
  })

  it('rejects an end time that is not after the start time', async () => {
    mountModal()
    setValue('#entry-title', '讀書')
    setValue('#entry-end-time', '18:00')
    await flushPromises()
    button('儲存').click()
    await flushPromises()
    expect(createMock).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('結束時間需晚於開始時間')
  })

  it('creates a study entry and emits the returned conflicts', async () => {
    const conflict = entry({ id: 3, title: '和 Yuki 交換' })
    createMock.mockResolvedValue({ entry: entry({ id: 9 }), conflicts: [conflict] })
    const w = mountModal()
    setValue('#entry-title', '  Python 刷題 ')
    setValue('#entry-start-time', '20:00')
    setValue('#entry-end-time', '22:00')
    await flushPromises()
    button('儲存').click()
    await flushPromises()

    expect(createMock).toHaveBeenCalledWith({
      title: 'Python 刷題',
      kind: 'study',
      start_at: '2026-12-10T20:00:00',
      end_at: '2026-12-10T22:00:00',
      location: '',
      note: '',
      partner_id: null,
    })
    expect(w.emitted('saved')?.[0]).toEqual([[conflict]])
    expect(w.emitted('close')).toBeTruthy()
  })

  it('only sends a partner for exchange entries', async () => {
    listConnectionsMock.mockResolvedValue([
      {
        id: 1,
        user: { id: 42, username: 'yuki', nickname: 'Yuki', avatar_url: null, school: '', department: '', grade: '' },
        purpose: 'language',
        created_at: '2026-12-01T10:00:00',
      } as never,
    ])
    createMock.mockResolvedValue({ entry: entry({ id: 10 }), conflicts: [] })
    mountModal()
    setValue('#entry-title', '日文交換')
    setValue('#entry-kind', 'exchange')
    await flushPromises()
    setValue('#entry-partner', '42')
    await flushPromises()
    button('儲存').click()
    await flushPromises()
    expect(createMock.mock.calls[0][0]).toMatchObject({ kind: 'exchange', partner_id: 42 })
  })

  it('updates an existing entry by id', async () => {
    updateMock.mockResolvedValue({ entry: entry(), conflicts: [] })
    mountModal({ entry: entry() })
    await flushPromises()
    expect(field('#entry-title').value).toBe('初會第三章習題')
    setValue('#entry-location', '研究室')
    await flushPromises()
    button('儲存').click()
    await flushPromises()
    expect(updateMock).toHaveBeenCalledWith(7, expect.objectContaining({ location: '研究室' }))
    expect(createMock).not.toHaveBeenCalled()
  })

  it('deletes only after the inline confirmation', async () => {
    deleteMock.mockResolvedValue(undefined)
    const w = mountModal({ entry: entry() })
    await flushPromises()
    button('刪除行程').click()
    await flushPromises()
    expect(deleteMock).not.toHaveBeenCalled()
    button('刪除').click()
    await flushPromises()
    expect(deleteMock).toHaveBeenCalledWith(7)
    expect(w.emitted('deleted')).toBeTruthy()
  })

  it('shows a server time-range error under the end time', async () => {
    createMock.mockRejectedValue(new ApiError(422, 'invalid_time_range', '結束時間錯誤'))
    mountModal()
    setValue('#entry-title', '讀書')
    await flushPromises()
    button('儲存').click()
    await flushPromises()
    expect(document.body.textContent).toContain('結束時間錯誤')
  })

  it('submits when Enter is pressed in a field', async () => {
    createMock.mockResolvedValue({ entry: entry({ id: 11 }), conflicts: [] })
    mountModal()
    setValue('#entry-title', '英文單字')
    await flushPromises()
    field('#entry-title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(createMock).toHaveBeenCalledTimes(1)
  })
})
