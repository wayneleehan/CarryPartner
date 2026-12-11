import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createExchange } from '@/api/calendar'
import { listConnections } from '@/api/invitations'
import { listEvents } from '@/api/events'
import SelectField from '@/components/ui/SelectField.vue'
import ExchangeFormModal from './ExchangeFormModal.vue'

vi.mock('@/api/calendar', () => ({
  createExchange: vi.fn(),
}))
vi.mock('@/api/invitations', () => ({
  listConnections: vi.fn(),
}))
vi.mock('@/api/events', () => ({
  listEvents: vi.fn(),
}))

let wrapper: VueWrapper | undefined

beforeEach(() => {
  vi.mocked(createExchange).mockReset()
  vi.mocked(listConnections).mockResolvedValue([])
  vi.mocked(listEvents).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 50 })
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

async function openModal(): Promise<void> {
  wrapper = mount(ExchangeFormModal, {
    props: { open: true },
    attachTo: document.body,
  })
  await flushPromises()
}

function submitForm(): void {
  const form = document.querySelector('form.exchange-form') as HTMLFormElement
  form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }))
}

function setInput(index: number, value: string): void {
  const input = document.querySelectorAll<HTMLInputElement>('input')[index]!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('ExchangeFormModal', () => {
  it('shows the title error and does not call the API when the title is empty', async () => {
    await openModal()
    submitForm()
    await flushPromises()
    expect(createExchange).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('請輸入標題')
  })

  it('lists only hosted events and attended events I am going to (not maybe)', async () => {
    const ev = (id: number, title: string, my_rsvp: 'going' | 'maybe' | null) =>
      ({ id, title, my_rsvp }) as never
    vi.mocked(listEvents).mockImplementation(async (q) => {
      const items =
        q?.mine === 'hosting'
          ? [ev(1, '我主辦的讀書會', null)]
          : [ev(2, '我會去的講座', 'going'), ev(3, '只是可能去的活動', 'maybe'), ev(1, '我主辦的讀書會', 'going')]
      return { items, total: items.length, page: 1, page_size: 50 } as never
    })
    // 選項在 open 由 false 變 true 時載入，所以先掛載關閉狀態再打開
    wrapper = mount(ExchangeFormModal, { props: { open: false }, attachTo: document.body })
    await wrapper.setProps({ open: true })
    await flushPromises()
    const eventSelect = wrapper.findAllComponents(SelectField).at(1)!
    const labels = (eventSelect.props('options') as { label: string }[]).map((o) => o.label)
    expect(labels).toEqual(['我主辦的讀書會', '我會去的講座'])
  })

  it('sends the record with seconds appended to the datetime and emits saved', async () => {
    vi.mocked(createExchange).mockResolvedValue({} as never)
    await openModal()
    setInput(0, '期中報告討論')
    setInput(1, '2020-01-01T10:00')
    await flushPromises()
    submitForm()
    await flushPromises()
    expect(createExchange).toHaveBeenCalledWith({
      title: '期中報告討論',
      happened_at: '2020-01-01T10:00:00',
      note: '',
      partner_id: null,
      event_id: null,
    })
    expect(wrapper?.emitted('saved')).toHaveLength(1)
  })
})
