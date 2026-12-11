import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CommunityCategoryGrid from './CommunityCategoryGrid.vue'

describe('CommunityCategoryGrid', () => {
  it('shows six categories with counts, loading and failed states', () => {
    const wrapper = mount(CommunityCategoryGrid, {
      props: {
        counts: { course: 4, skill: null },
        active: '',
      },
    })
    const cells = wrapper.findAll('.cat')
    expect(cells).toHaveLength(6)
    expect(cells[0].text()).toContain('課程學習')
    expect(cells[0].text()).toContain('4 個社群')
    expect(cells[2].text()).toContain('—')
    expect(cells[1].text()).toContain('…')
  })

  it('emits select with the category key and marks the active cell', async () => {
    const wrapper = mount(CommunityCategoryGrid, {
      props: { counts: {}, active: 'language' },
    })
    const cells = wrapper.findAll('.cat')
    expect(cells[1].attributes('aria-pressed')).toBe('true')
    await cells[0].trigger('click')
    expect(wrapper.emitted('select')?.[0]).toEqual(['course'])
  })
})
