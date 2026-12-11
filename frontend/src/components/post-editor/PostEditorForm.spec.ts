import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import PostEditorForm from './PostEditorForm.vue'
import { createEmptyForm, OTHER_NEED, type PostFormErrors, type PostFormState } from './formModel'

vi.mock('@/api/profile', () => ({ searchTags: vi.fn().mockResolvedValue([]) }))
vi.mock('@/api/uploads', () => ({ uploadImage: vi.fn() }))

let wrapper: VueWrapper | undefined

function mountForm(form: PostFormState, errors: PostFormErrors = {}, isEdit = false) {
  wrapper = mount(PostEditorForm, {
    props: { modelValue: form, errors, isEdit },
    attachTo: document.body,
  })
  return wrapper
}

function buttonByText(w: VueWrapper, text: string) {
  const found = w.findAll('button').find((b) => b.text() === text)
  if (!found) throw new Error(`找不到按鈕：${text}`)
  return found
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

describe('PostEditorForm', () => {
  it('點選分類只發出 category 事件（子分類清空由父層 withCategory 處理）', async () => {
    const w = mountForm({ ...createEmptyForm('course'), subcategory: '課程問題' })
    await buttonByText(w, '興趣交流').trigger('click')
    expect(w.emitted('category')).toEqual([['interest']])
  })

  it('再點目前已選的分類不發出事件', async () => {
    const w = mountForm(createEmptyForm('course'))
    await buttonByText(w, '課程交流').trigger('click')
    expect(w.emitted('category')).toBeUndefined()
  })

  it('只有 recruit 才顯示人數欄位', () => {
    const recruit = mountForm({ ...createEmptyForm('recruit'), subcategory: '找活動夥伴', headcount: '6' })
    expect(recruit.find('[data-field="headcount"]').exists()).toBe(true)
    recruit.unmount()
    wrapper = undefined

    const course = mountForm(createEmptyForm('course'))
    expect(course.find('[data-field="headcount"]').exists()).toBe(false)
  })

  it('招募狀態只在編輯 recruit 貼文時顯示', () => {
    const create = mountForm(createEmptyForm('recruit'), {}, false)
    expect(create.find('[data-field="recruit_status"]').exists()).toBe(false)
    create.unmount()
    wrapper = undefined

    const edit = mountForm(createEmptyForm('recruit'), {}, true)
    expect(edit.find('[data-field="recruit_status"]').exists()).toBe(true)
  })

  it('顯示欄位錯誤訊息', () => {
    const w = mountForm(createEmptyForm('course'), { title: '請輸入標題' })
    expect(w.text()).toContain('請輸入標題')
  })

  it('選「其他」需求類型發出 patch，且只有此狀態才顯示自訂輸入', async () => {
    const w = mountForm(createEmptyForm('course'))
    expect(w.text()).not.toContain('自訂需求類型')
    await buttonByText(w, '其他').trigger('click')
    expect(w.emitted('patch')?.at(-1)).toEqual([{ needChoice: OTHER_NEED }])

    wrapper?.unmount()
    const other = mountForm({ ...createEmptyForm('course'), needChoice: OTHER_NEED })
    expect(other.text()).toContain('自訂需求類型')
  })

  it('連續的文字與子分類更新不互相覆蓋（發出 patch，不依賴過期的 props）', async () => {
    const w = mountForm(createEmptyForm('course'))
    await buttonByText(w, '課程問題').trigger('click')
    await w.find('[data-field="title"] input').setValue('標題')
    const patches = w.emitted('patch')?.map((args) => args[0])
    expect(patches).toEqual([{ subcategory: '課程問題' }, { title: '標題' }])
  })
})
