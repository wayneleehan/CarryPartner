import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { searchTags } from '@/api/profile'
import type { TagInput, TagRef } from '@/api/types'
import TagPicker from './TagPicker.vue'

vi.mock('@/api/profile', () => ({
  searchTags: vi.fn(),
}))

const DEBOUNCE_MS = 250

let wrapper: VueWrapper | undefined

function mountPicker(props: { modelValue?: TagInput[]; max?: number } = {}) {
  wrapper = mount(TagPicker, {
    props: {
      modelValue: [],
      allowedCategories: ['skill', 'language'],
      ...props,
    },
    attachTo: document.body,
  })
  return wrapper
}

function typeQuery(w: VueWrapper, value: string): void {
  const input = w.find('input')
  input.setValue(value)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(searchTags).mockReset()
  vi.mocked(searchTags).mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
})

describe('TagPicker', () => {
  it('debounces autocomplete and adds a suggestion on click', async () => {
    const suggestion: TagRef = { id: 1, name: 'Python', category: 'skill' }
    vi.mocked(searchTags).mockResolvedValue([suggestion])
    const w = mountPicker()

    typeQuery(w, 'Py')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1)
    expect(searchTags).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    await flushPromises()
    expect(searchTags).toHaveBeenCalledWith({ category: 'skill', q: 'Py', limit: 8 })

    await w.find('.tag-picker__option').trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual([
      [{ name: 'Python', category: 'skill' }],
    ])
  })

  it('adds the typed name on Enter', async () => {
    const w = mountPicker()
    typeQuery(w, '  Java  ')
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')?.[0]).toEqual([
      [{ name: 'Java', category: 'skill' }],
    ])
  })

  it('rejects empty, whitespace-only and over-40-char names', async () => {
    const w = mountPicker()
    typeQuery(w, '   ')
    await w.find('input').trigger('keydown', { key: 'Enter' })
    typeQuery(w, 'x'.repeat(41))
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('accepts a 40-char name and passes maxlength to the input', async () => {
    const w = mountPicker()
    expect(w.find('input').attributes('maxlength')).toBe('40')
    typeQuery(w, 'x'.repeat(40))
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')?.[0]).toEqual([
      [{ name: 'x'.repeat(40), category: 'skill' }],
    ])
  })

  it('does not add a tag on Enter during IME composition', async () => {
    const w = mountPicker()
    typeQuery(w, '注音')
    const input = w.find('input').element
    const composing = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
    input.dispatchEvent(composing)
    const legacy = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    Object.defineProperty(legacy, 'keyCode', { value: 229 })
    input.dispatchEvent(legacy)
    expect(w.emitted('update:modelValue')).toBeUndefined()

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(w.emitted('update:modelValue')?.[0]).toEqual([
      [{ name: '注音', category: 'skill' }],
    ])
  })

  it('ignores duplicates in the same category, ignoring case', async () => {
    const w = mountPicker({ modelValue: [{ name: 'python', category: 'skill' }] })
    typeQuery(w, 'Python')
    await w.find('input').trigger('keydown', { key: 'Enter' })
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('disables input and shows the hint once max is reached', () => {
    const w = mountPicker({
      max: 2,
      modelValue: [
        { name: 'A', category: 'skill' },
        { name: 'B', category: 'skill' },
      ],
    })
    expect(w.find('input').attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('最多 2 個標籤')
  })

  it('removes a selected tag', async () => {
    const w = mountPicker({ modelValue: [{ name: 'Java', category: 'skill' }] })
    await w.find('button[aria-label="移除 Java"]').trigger('click')
    expect(w.emitted('update:modelValue')?.[0]).toEqual([[]])
  })
})
