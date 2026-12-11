import { describe, expect, it } from 'vitest'
import { postMatchesTopic, userMatchesTopic, type TopicTag } from './topics'

const tag = (category: TopicTag['category'], kind: TopicTag['kind'], name = 'x'): TopicTag => ({
  category,
  kind,
  name,
})

describe('userMatchesTopic（§5.11）', () => {
  it('course：有任一 course have 為真；course want 不算', () => {
    expect(userMatchesTopic('course', [tag('course', 'have', '經濟學原理')])).toBe(true)
    expect(userMatchesTopic('course', [tag('course', 'want', '經濟學原理')])).toBe(false)
  })

  it('language：have 或 want 皆算', () => {
    expect(userMatchesTopic('language', [tag('language', 'have', '日文')])).toBe(true)
    expect(userMatchesTopic('language', [tag('language', 'want', '英文')])).toBe(true)
    expect(userMatchesTopic('language', [tag('skill', 'have', 'Python')])).toBe(false)
  })

  it('skill：有任一 skill have 為真；skill want 不算', () => {
    expect(userMatchesTopic('skill', [tag('skill', 'have', 'Python')])).toBe(true)
    expect(userMatchesTopic('skill', [tag('skill', 'want', '剪輯')])).toBe(false)
  })

  it('interest：interest 或 sport 的 have 為真；want 不算', () => {
    expect(userMatchesTopic('interest', [tag('interest', 'have', '攝影')])).toBe(true)
    expect(userMatchesTopic('interest', [tag('sport', 'have', '羽球')])).toBe(true)
    expect(userMatchesTopic('interest', [tag('interest', 'want', '音樂')])).toBe(false)
  })

  it('project：有 need 標籤「專案合作」或「找分組組員」為真，其他 need 名稱不算', () => {
    expect(userMatchesTopic('project', [tag('need', 'want', '專案合作')])).toBe(true)
    expect(userMatchesTopic('project', [tag('need', 'want', '找分組組員')])).toBe(true)
    expect(userMatchesTopic('project', [tag('need', 'want', '語言交換')])).toBe(false)
    expect(userMatchesTopic('project', [tag('skill', 'have', '專案合作')])).toBe(false)
  })

  it('空標籤清單對所有主題皆為假', () => {
    for (const topic of ['course', 'language', 'skill', 'interest', 'project'] as const) {
      expect(userMatchesTopic(topic, [])).toBe(false)
    }
  })
})

describe('postMatchesTopic（§7.5）', () => {
  it('course／language／interest 依貼文分類', () => {
    expect(postMatchesTopic('course', { category: 'course', tagCategories: [] })).toBe(true)
    expect(postMatchesTopic('course', { category: 'language', tagCategories: [] })).toBe(false)
    expect(postMatchesTopic('language', { category: 'language', tagCategories: [] })).toBe(true)
    expect(postMatchesTopic('language', { category: 'course', tagCategories: [] })).toBe(false)
    expect(postMatchesTopic('interest', { category: 'interest', tagCategories: [] })).toBe(true)
    expect(postMatchesTopic('interest', { category: 'recruit', tagCategories: [] })).toBe(false)
  })

  it('skill：貼文帶有 skill 類標籤即為真，與貼文分類無關', () => {
    expect(postMatchesTopic('skill', { category: 'recruit', tagCategories: ['skill'] })).toBe(true)
    expect(postMatchesTopic('skill', { category: 'course', tagCategories: ['interest'] })).toBe(false)
  })

  it('project：貼文分類為 recruit 才為真', () => {
    expect(postMatchesTopic('project', { category: 'recruit', tagCategories: [] })).toBe(true)
    expect(postMatchesTopic('project', { category: 'course', tagCategories: ['skill'] })).toBe(false)
  })
})
