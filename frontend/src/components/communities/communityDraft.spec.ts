import { describe, expect, it } from 'vitest'
import { blankDraft, draftToPayload, validateDraft } from './communityDraft'

describe('communityDraft', () => {
  it('blank draft reports required fields', () => {
    const errors = validateDraft(blankDraft())
    expect(errors.name).toBeTruthy()
    expect(errors.category).toBeTruthy()
    expect(errors.description).toBeTruthy()
    expect(errors.max_members).toBeUndefined()
  })

  it('rejects member limits outside 2–500 and non-integers', () => {
    const base = { ...blankDraft(), name: 'A', category: 'skill' as const, description: 'd' }
    expect(validateDraft({ ...base, max_members: '1' }).max_members).toBeTruthy()
    expect(validateDraft({ ...base, max_members: '501' }).max_members).toBeTruthy()
    expect(validateDraft({ ...base, max_members: '2.5' }).max_members).toBeTruthy()
    expect(validateDraft({ ...base, max_members: '' }).max_members).toBeTruthy()
    expect(validateDraft({ ...base, max_members: '2' })).toEqual({})
  })

  it('builds a trimmed payload with numeric max_members', () => {
    const payload = draftToPayload({
      ...blankDraft(),
      name: '  Python 初學者交流 ',
      category: 'skill',
      description: ' 一起學 Python ',
      goal_text: ' ',
      max_members: '30',
      visibility: 'private',
    })
    expect(payload).toMatchObject({
      name: 'Python 初學者交流',
      category: 'skill',
      description: '一起學 Python',
      goal_text: '',
      max_members: 30,
      visibility: 'private',
      avatar_url: null,
      tags: [],
    })
  })
})
