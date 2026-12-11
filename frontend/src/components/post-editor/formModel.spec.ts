import { describe, expect, it } from 'vitest'
import type { PostDetail } from '@/api/types'
import {
  buildPostPayload,
  createEmptyForm,
  formFromPost,
  OTHER_NEED,
  validatePostForm,
  withCategory,
  type PostFormState,
} from './formModel'

function filled(overrides: Partial<PostFormState> = {}): PostFormState {
  return {
    ...createEmptyForm('course'),
    subcategory: '課程問題',
    title: '會計學一起複習',
    body: '每週一次，一起整理筆記。',
    needChoice: '考試準備',
    mode: 'online',
    timeSlots: ['weekday_night'],
    tags: [{ name: '初級會計', category: 'course' }],
    ...overrides,
  }
}

describe('withCategory', () => {
  it('清空子分類，並在離開 recruit 時清掉人數', () => {
    const form = filled({ category: 'recruit', subcategory: '找讀書夥伴', headcount: '5', recruitStatus: 'full' })
    const next = withCategory(form, 'course')
    expect(next.category).toBe('course')
    expect(next.subcategory).toBe('')
    expect(next.headcount).toBe('')
  })

  it('進入 recruit 時狀態預設為 open', () => {
    const next = withCategory(filled({ recruitStatus: 'closed' }), 'recruit')
    expect(next.recruitStatus).toBe('open')
  })

  it('選同一分類時不改動', () => {
    const form = filled()
    expect(withCategory(form, 'course')).toBe(form)
  })
})

describe('validatePostForm', () => {
  it('通過完整表單', () => {
    expect(validatePostForm(filled())).toEqual({})
  })

  it('缺分類、標題與內容時回傳欄位錯誤', () => {
    const errors = validatePostForm(createEmptyForm())
    expect(errors.category).toBeTruthy()
    expect(errors.title).toBeTruthy()
    expect(errors.body).toBeTruthy()
  })

  it('子分類必須屬於該分類', () => {
    const errors = validatePostForm(filled({ subcategory: '尋找專案組員' }))
    expect(errors.subcategory).toBeTruthy()
  })

  it('標題以字元計算上限 100 字', () => {
    expect(validatePostForm(filled({ title: '字'.repeat(100) })).title).toBeUndefined()
    expect(validatePostForm(filled({ title: '字'.repeat(101) })).title).toBeTruthy()
  })

  it('人數只在 recruit 檢查，且需為 1–50 的整數', () => {
    const recruit = (headcount: string) =>
      validatePostForm(filled({ category: 'recruit', subcategory: '找讀書夥伴', headcount }))
    expect(recruit('').headcount).toBeUndefined()
    expect(recruit('50').headcount).toBeUndefined()
    expect(recruit('0').headcount).toBeTruthy()
    expect(recruit('51').headcount).toBeTruthy()
    expect(recruit('2.5').headcount).toBeTruthy()
    expect(validatePostForm(filled({ headcount: '99' })).headcount).toBeUndefined()
  })

  it('選了「其他」需求類型就必須填寫', () => {
    expect(validatePostForm(filled({ needChoice: OTHER_NEED, needCustom: '  ' })).need_type).toBeTruthy()
  })
})

describe('buildPostPayload', () => {
  it('非 recruit 不送人數，自訂需求類型去除空白', () => {
    const payload = buildPostPayload(
      filled({ headcount: '10', needChoice: OTHER_NEED, needCustom: '  期末報告搭檔 ', title: ' 標題 ' }),
    )
    expect(payload.headcount).toBeNull()
    expect(payload.need_type).toBe('期末報告搭檔')
    expect(payload.title).toBe('標題')
  })

  it('recruit 送出人數為數字，未填需求類型為 null', () => {
    const payload = buildPostPayload(
      filled({ category: 'recruit', subcategory: '找活動夥伴', headcount: '4', needChoice: '' }),
    )
    expect(payload.headcount).toBe(4)
    expect(payload.need_type).toBeNull()
  })
})

describe('formFromPost', () => {
  it('把非預設的需求類型還原為自訂輸入', () => {
    const post = {
      category: 'course',
      subcategory: '課程問題',
      title: 't',
      body: 'b',
      need_type: '自訂需求',
      mode: 'any',
      time_slots: ['flexible'],
      headcount: null,
      recruit_status: null,
      image_url: null,
      tags: [{ id: 1, name: '統計學', category: 'course' }],
    } as unknown as PostDetail

    const form = formFromPost(post)
    expect(form.needChoice).toBe(OTHER_NEED)
    expect(form.needCustom).toBe('自訂需求')
    expect(form.tags).toEqual([{ name: '統計學', category: 'course' }])
    expect(form.headcount).toBe('')
  })
})
