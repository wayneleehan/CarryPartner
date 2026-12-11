import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TextFilterBar from './TextFilterBar.vue'

const groups = [
  {
    key: 'grade',
    label: '年級',
    options: [
      { value: 'g1', label: '大一' },
      { value: 'g2', label: '大二' },
    ],
  },
  {
    key: 'topic',
    label: '主題',
    multiple: true,
    options: [
      { value: 'math', label: '數學' },
      { value: 'lang', label: '語言' },
    ],
  },
]

function optionButton(wrapper: ReturnType<typeof mount>, label: string) {
  const btn = wrapper.findAll('button.filter-bar__option').find((b) => b.text().includes(label))
  if (!btn) throw new Error(`option not found: ${label}`)
  return btn
}

describe('TextFilterBar', () => {
  it('single select: selecting emits a new object, clicking the selected option again cancels', async () => {
    const modelValue = { grade: '', topic: [] as string[] }
    const wrapper = mount(TextFilterBar, { props: { groups, modelValue } })

    await optionButton(wrapper, '大一').trigger('click')
    const first = wrapper.emitted('update:modelValue')![0]![0] as Record<string, unknown>
    expect(first).toEqual({ grade: 'g1', topic: [] })
    expect(first).not.toBe(modelValue)
    expect(modelValue.grade).toBe('')

    await wrapper.setProps({ modelValue: { grade: 'g1', topic: [] } })
    await optionButton(wrapper, '大一').trigger('click')
    const cancelled = wrapper.emitted('update:modelValue')![1]![0] as Record<string, unknown>
    expect(cancelled).toEqual({ grade: '', topic: [] })
  })

  it('multiple select: toggling adds and removes values without mutating the input', async () => {
    const modelValue = { grade: '', topic: ['math'] }
    const wrapper = mount(TextFilterBar, { props: { groups, modelValue } })

    await optionButton(wrapper, '語言').trigger('click')
    const added = wrapper.emitted('update:modelValue')![0]![0] as Record<string, unknown>
    expect(added).toEqual({ grade: '', topic: ['math', 'lang'] })
    expect(modelValue.topic).toEqual(['math'])

    await wrapper.setProps({ modelValue: { grade: '', topic: ['math', 'lang'] } })
    await optionButton(wrapper, '數學').trigger('click')
    const removed = wrapper.emitted('update:modelValue')![1]![0] as Record<string, unknown>
    expect(removed).toEqual({ grade: '', topic: ['lang'] })
  })

  it('marks selected options with aria-pressed and a check icon (non-colour cue)', async () => {
    const wrapper = mount(TextFilterBar, {
      props: { groups, modelValue: { grade: 'g2', topic: ['lang'] } },
    })
    const selected = optionButton(wrapper, '大二')
    expect(selected.attributes('aria-pressed')).toBe('true')
    expect(selected.find('svg').exists()).toBe(true)
    expect(optionButton(wrapper, '大一').find('svg').exists()).toBe(false)
    expect(optionButton(wrapper, '大一').attributes('aria-pressed')).toBe('false')
  })

  it('on narrow screens collapses into a 篩選 button that opens a sheet with the options', async () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width: 767px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia
    const wrapper = mount(TextFilterBar, {
      props: { groups, modelValue: { grade: 'g1', topic: [] } },
      attachTo: document.body,
    })
    expect(wrapper.find('button.filter-bar__option').exists()).toBe(false)
    expect(wrapper.find('.filter-bar__badge').text()).toBe('1')
    await wrapper.find('.filter-bar__trigger').trigger('click')
    expect(document.querySelectorAll('button.filter-bar__option').length).toBe(4)
    wrapper.unmount()
    window.matchMedia = original
  })
})
