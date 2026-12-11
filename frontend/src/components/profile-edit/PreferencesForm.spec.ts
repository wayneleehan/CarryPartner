import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PreferencesForm from './PreferencesForm.vue'

function chipByLabel(wrapper: ReturnType<typeof mount>, label: string) {
  return wrapper.findAll('button.chip').find((b) => b.text() === label)!
}

describe('PreferencesForm', () => {
  it('emits the updated collab modes when a chip is toggled on', async () => {
    const wrapper = mount(PreferencesForm, {
      props: { collabModes: ['group'], timeSlots: [] },
    })
    await chipByLabel(wrapper, '線上交流').trigger('click')

    expect(wrapper.emitted('update:collabModes')?.[0]).toEqual([['group', 'online']])
  })

  it('removes a time slot that is already selected', async () => {
    const wrapper = mount(PreferencesForm, {
      props: { collabModes: [], timeSlots: ['weekday_night', 'flexible'] },
    })
    await chipByLabel(wrapper, '平日晚上').trigger('click')

    expect(wrapper.emitted('update:timeSlots')?.[0]).toEqual([['flexible']])
  })

  it('marks selected options as pressed', () => {
    const wrapper = mount(PreferencesForm, {
      props: { collabModes: ['one_on_one'], timeSlots: ['weekend_day'] },
    })

    expect(chipByLabel(wrapper, '一對一討論').attributes('aria-pressed')).toBe('true')
    expect(chipByLabel(wrapper, '週末白天').attributes('aria-pressed')).toBe('true')
    expect(chipByLabel(wrapper, '實體交流').attributes('aria-pressed')).toBe('false')
  })
})
