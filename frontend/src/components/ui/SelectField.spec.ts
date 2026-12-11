import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import SelectField from './SelectField.vue'

function selectEl(wrapper: ReturnType<typeof mount>): HTMLSelectElement {
  return wrapper.find('select').element as HTMLSelectElement
}

describe('SelectField', () => {
  it('keeps the selected value in sync when options load after mount', async () => {
    const wrapper = mount(SelectField, {
      props: { modelValue: 'b', label: '年級', options: [] },
    })
    await wrapper.setProps({
      options: [
        { value: 'a', label: '大一' },
        { value: 'b', label: '大二' },
      ],
    })
    expect(selectEl(wrapper).value).toBe('b')
  })

  it('emits update:modelValue on change', async () => {
    const wrapper = mount(SelectField, {
      props: {
        modelValue: 'a',
        label: '年級',
        options: [
          { value: 'a', label: '大一' },
          { value: 'b', label: '大二' },
        ],
      },
    })
    selectEl(wrapper).value = 'b'
    await wrapper.find('select').trigger('change')
    expect(wrapper.emitted('update:modelValue')).toEqual([['b']])
  })
})
