import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import CommunityForm from './CommunityForm.vue'

describe('CommunityForm', () => {
  it('shows errors and does not submit when required fields are empty', async () => {
    const wrapper = mount(CommunityForm)
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('submit')).toBeUndefined()
    expect(wrapper.text()).toContain('請輸入社群名稱')
    expect(wrapper.text()).toContain('請選擇社群分類')
  })

  it('emits a create payload once the form is valid', async () => {
    const wrapper = mount(CommunityForm)
    await wrapper.find('input[name="name"]').setValue('英文口說同好')
    await wrapper.find('select[name="category"]').setValue('language')
    await wrapper.find('textarea[name="description"]').setValue('每週一次英文對話')
    await wrapper.find('form').trigger('submit')

    const emitted = wrapper.emitted('submit')
    expect(emitted).toHaveLength(1)
    expect(emitted?.[0][0]).toMatchObject({
      name: '英文口說同好',
      category: 'language',
      description: '每週一次英文對話',
      max_members: 50,
      visibility: 'public',
    })
  })

  it('switches visibility to private from the chip group', async () => {
    const wrapper = mount(CommunityForm)
    const priv = wrapper.findAll('button').find((b) => b.text() === '私密')
    expect(priv).toBeDefined()
    await priv!.trigger('click')
    await wrapper.find('input[name="name"]').setValue('秘密基地')
    await wrapper.find('select[name="category"]').setValue('interest')
    await wrapper.find('textarea[name="description"]').setValue('只給熟人')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.emitted('submit')?.[0][0]).toMatchObject({ visibility: 'private' })
  })
})
