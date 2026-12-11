import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PeopleFilters from './PeopleFilters.vue'

function buttonByText(wrapper: ReturnType<typeof mount>, text: string) {
  const btn = wrapper.findAll('button').find((b) => b.text() === text)
  if (!btn) throw new Error(`找不到按鈕：${text}`)
  return btn
}

function lastEmitted(wrapper: ReturnType<typeof mount>): Record<string, string> {
  const emitted = wrapper.emitted('update:values')
  expect(emitted).toBeTruthy()
  return emitted!.at(-1)![0] as Record<string, string>
}

describe('PeopleFilters', () => {
  it('選 chip 不會立即送出，按「套用條件」才一次送出合併後的條件', async () => {
    const wrapper = mount(PeopleFilters, { props: { values: { course: '經濟學' } } })
    await buttonByText(wrapper, '線上交流').trigger('click')
    expect(wrapper.emitted('update:values')).toBeUndefined()

    await wrapper.find('form').trigger('submit')
    expect(lastEmitted(wrapper)).toEqual({ course: '經濟學', mode: 'online' })
  })

  it('文字條件去除前後空白，預設排序（媒合度）不寫入條件', async () => {
    const wrapper = mount(PeopleFilters, { props: { values: {} } })
    await wrapper.find('input[name="skill"]').setValue('  Python  ')
    await wrapper.find('form').trigger('submit')

    expect(lastEmitted(wrapper)).toEqual({ skill: 'Python' })
  })

  it('主題 chip 再點一次即取消，其他條件保留', async () => {
    const wrapper = mount(PeopleFilters, {
      props: { values: { topic: 'language', school: '測試大學' } },
    })
    const chip = buttonByText(wrapper, '語言交流')
    expect(chip.attributes('aria-pressed')).toBe('true')
    await chip.trigger('click')
    await wrapper.find('form').trigger('submit')

    expect(lastEmitted(wrapper)).toEqual({ school: '測試大學' })
  })

  it('需求快選與排序「最新」會送出', async () => {
    const wrapper = mount(PeopleFilters, { props: { values: {} } })
    await buttonByText(wrapper, '找讀書夥伴').trigger('click')
    await buttonByText(wrapper, '最新').trigger('click')
    await wrapper.find('form').trigger('submit')

    expect(lastEmitted(wrapper)).toEqual({ need: '找讀書夥伴', sort: 'newest' })
  })

  it('清除條件送出空物件；沒有條件時不顯示清除鈕', async () => {
    const empty = mount(PeopleFilters, { props: { values: {} } })
    expect(empty.findAll('button').some((b) => b.text() === '清除條件')).toBe(false)

    const wrapper = mount(PeopleFilters, { props: { values: { course: '經濟學' } } })
    await buttonByText(wrapper, '清除條件').trigger('click')
    expect(lastEmitted(wrapper)).toEqual({})
  })
})
