import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { addMyTag, deleteMyTag, listMyTags, searchTags, updateMyTag } from '@/api/profile'
import { ApiError } from '@/api/errors'
import type { TagCategory, TagKind, UserTag } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import TagManager from './TagManager.vue'

vi.mock('@/api/profile', () => ({
  listMyTags: vi.fn(),
  addMyTag: vi.fn(),
  deleteMyTag: vi.fn(),
  updateMyTag: vi.fn(),
  searchTags: vi.fn(),
}))

function userTag(
  id: number,
  name: string,
  category: TagCategory,
  kind: TagKind = 'have',
  note = '',
): UserTag {
  return { id, tag: { id: 100 + id, name, category }, kind, note }
}

let wrapper: VueWrapper | undefined

function mountManager(groups?: ('have' | 'want' | 'need')[]): VueWrapper {
  wrapper = mount(TagManager, {
    props: groups ? { groups } : {},
    global: {},
    attachTo: document.body,
  })
  return wrapper
}

function sectionByTitle(w: VueWrapper, title: string) {
  return w
    .findAll('.tag-section')
    .find((s) => s.find('.tag-section__title').exists() && s.find('.tag-section__title').text() === title)
}

beforeEach(() => {
  vi.mocked(listMyTags).mockReset()
  vi.mocked(addMyTag).mockReset()
  vi.mocked(deleteMyTag).mockReset()
  vi.mocked(updateMyTag).mockReset()
  vi.mocked(searchTags).mockReset()
  vi.mocked(searchTags).mockResolvedValue([])
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('TagManager', () => {
  it('shows existing have tags and quick-add presets that are not yet added', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(1, 'Python', 'skill')])
    const w = mountManager(['have'])
    await flushPromises()

    const skill = sectionByTitle(w, '專業技能')
    expect(skill).toBeDefined()
    // Python 已加入，不應再出現在快速加入；Java 仍可加入
    const quick = skill!.find('[aria-label="快速加入的預設標籤"]')
    expect(quick.text()).toContain('Java')
    expect(quick.text()).not.toContain('Python')
    expect(skill!.find('[aria-label="專業技能的標籤"]').text()).toContain('Python')
  })

  it('adds a preset tag with the chosen category and kind', async () => {
    vi.mocked(listMyTags).mockResolvedValue([])
    vi.mocked(addMyTag).mockResolvedValue(userTag(2, 'Java', 'skill'))
    const w = mountManager(['have'])
    await flushPromises()

    const skill = sectionByTitle(w, '專業技能')!
    const java = skill.findAll('button').find((b) => b.text().includes('Java'))
    await java!.trigger('click')
    await flushPromises()

    expect(addMyTag).toHaveBeenCalledWith({ name: 'Java', category: 'skill', kind: 'have' })
    expect(w.text()).toContain('Java')
  })

  it('adds a custom tag from the input and blocks a duplicate locally', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(1, 'Python', 'skill')])
    vi.mocked(addMyTag).mockResolvedValue(userTag(3, 'Rust', 'skill'))
    const w = mountManager(['have'])
    await flushPromises()

    const skill = sectionByTitle(w, '專業技能')!
    const input = skill.find('input')

    await input.setValue('python')
    await skill.find('form').trigger('submit')
    await flushPromises()
    expect(addMyTag).not.toHaveBeenCalled()
    expect(skill.find('.field__error').text()).toContain('已經在你的清單中')

    await input.setValue('Rust')
    await skill.find('form').trigger('submit')
    await flushPromises()
    expect(addMyTag).toHaveBeenCalledWith({ name: 'Rust', category: 'skill', kind: 'have' })
  })

  it('turns a 409 tag_exists response into a toast', async () => {
    vi.mocked(listMyTags).mockResolvedValue([])
    vi.mocked(addMyTag).mockRejectedValue(new ApiError(409, 'tag_exists', '重複'))
    const w = mountManager(['have'])
    await flushPromises()

    const skill = sectionByTitle(w, '專業技能')!
    await skill.find('input').setValue('Go')
    await skill.find('form').trigger('submit')
    await flushPromises()

    const toast = useToastStore()
    expect(toast.items.at(-1)?.text).toBe('這個標籤已經在你的清單中')
    expect(toast.items.at(-1)?.kind).toBe('error')
  })

  it('edits a tag note through the modal and sends only the changed field', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(1, 'Python', 'skill')])
    vi.mocked(updateMyTag).mockResolvedValue(userTag(1, 'Python', 'skill', 'have', '成績 A'))
    const w = mountManager(['have'])
    await flushPromises()

    const chip = w
      .findAll('.tag-item')
      .find((li) => li.find('.tag-label').exists() && li.find('.tag-label').text() === 'Python')
    await chip!.find('button.tag-main').trigger('click')
    await flushPromises()

    const modal = document.querySelector('.tag-edit') as HTMLFormElement | null
    expect(modal).not.toBeNull()
    // trait／need 才會隱藏 kind；一般類別應該有類型選項
    expect(modal!.querySelector('.tag-edit__kind')).not.toBeNull()

    const note = modal!.querySelector('input[maxlength="100"]') as HTMLInputElement
    note.value = '成績 A'
    note.dispatchEvent(new Event('input'))
    await flushPromises()

    ;(modal!.querySelector('button[type="submit"]') as HTMLButtonElement).click()
    await flushPromises()

    expect(updateMyTag).toHaveBeenCalledWith(1, { note: '成績 A' })
    expect(document.querySelector('.tag-edit')).toBeNull()
    expect(w.text()).toContain('成績 A')
  })

  it('hides the kind option for trait tags', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(7, '細心', 'trait')])
    const w = mountManager(['have'])
    await flushPromises()

    const chip = w
      .findAll('.tag-item')
      .find((li) => li.find('.tag-label').exists() && li.find('.tag-label').text() === '細心')
    await chip!.find('button.tag-main').trigger('click')
    await flushPromises()

    const modal = document.querySelector('.tag-edit')
    expect(modal).not.toBeNull()
    expect(modal!.querySelector('.tag-edit__kind')).toBeNull()
  })

  it('toggles need presets: adds when off, deletes when on', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(5, '找讀書夥伴', 'need', 'want')])
    vi.mocked(addMyTag).mockResolvedValue(userTag(6, '觀念解說', 'need', 'want'))
    vi.mocked(deleteMyTag).mockResolvedValue(undefined)
    const w = mountManager(['need'])
    await flushPromises()

    const toggles = w.find('[aria-label="預設標籤"]')
    const on = toggles.findAll('button').find((b) => b.text() === '找讀書夥伴')
    expect(on!.attributes('aria-pressed')).toBe('true')
    await on!.trigger('click')
    await flushPromises()
    expect(deleteMyTag).toHaveBeenCalledWith(5)

    const off = w.find('[aria-label="預設標籤"]').findAll('button').find((b) => b.text() === '觀念解說')
    await off!.trigger('click')
    await flushPromises()
    expect(addMyTag).toHaveBeenCalledWith({ name: '觀念解說', category: 'need', kind: 'want' })
  })

  it('removes a chip through its remove button', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(1, 'Python', 'skill')])
    vi.mocked(deleteMyTag).mockResolvedValue(undefined)
    const w = mountManager(['have'])
    await flushPromises()

    const li = w
      .findAll('.tag-item')
      .find((item) => item.find('.tag-label').exists() && item.find('.tag-label').text() === 'Python')
    await li!.find('button.tag-remove').trigger('click')
    await flushPromises()

    expect(deleteMyTag).toHaveBeenCalledWith(1)
    expect(sectionByTitle(w, '專業技能')!.find('[aria-label="專業技能的標籤"]').exists()).toBe(false)
  })

  it('asks for confirmation before deleting from the edit modal', async () => {
    vi.mocked(listMyTags).mockResolvedValue([userTag(1, 'Python', 'skill')])
    vi.mocked(deleteMyTag).mockResolvedValue(undefined)
    const w = mountManager(['have'])
    await flushPromises()

    const chip = w
      .findAll('.tag-item')
      .find((li) => li.find('.tag-label').exists() && li.find('.tag-label').text() === 'Python')
    await chip!.find('button.tag-main').trigger('click')
    await flushPromises()

    const findModalButton = (text: string) =>
      Array.from(document.querySelectorAll('.tag-edit button')).find(
        (b) => b.textContent?.trim() === text,
      ) as HTMLButtonElement | undefined

    findModalButton('刪除標籤')!.click()
    await flushPromises()
    expect(deleteMyTag).not.toHaveBeenCalled()
    expect(document.querySelector('.tag-edit__confirm')).not.toBeNull()

    findModalButton('確認刪除')!.click()
    await flushPromises()
    expect(deleteMyTag).toHaveBeenCalledWith(1)
  })

  it('does not submit a custom tag on Enter while an IME is composing', async () => {
    vi.mocked(listMyTags).mockResolvedValue([])
    vi.mocked(addMyTag).mockResolvedValue(userTag(4, 'Go', 'skill'))
    const w = mountManager(['have'])
    await flushPromises()

    const skill = sectionByTitle(w, '專業技能')!
    const input = skill.find('input')
    await input.setValue('Go')

    input.element.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
    )
    await flushPromises()
    expect(addMyTag).not.toHaveBeenCalled()

    input.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await flushPromises()
    expect(addMyTag).toHaveBeenCalledWith({ name: 'Go', category: 'skill', kind: 'have' })
  })

  it('shows an error state with a retry button when loading fails', async () => {
    vi.mocked(listMyTags).mockRejectedValueOnce(new ApiError(500, 'x', '[mock] 此功能尚未實作'))
    vi.mocked(listMyTags).mockResolvedValueOnce([])
    const w = mountManager()
    await flushPromises()

    expect(w.text()).toContain('標籤載入失敗')
    expect(w.text()).toContain('[mock] 此功能尚未實作')

    const retry = w.findAll('button').find((b) => b.text() === '重新載入')
    await retry!.trigger('click')
    await flushPromises()

    expect(w.text()).not.toContain('標籤載入失敗')
    expect(w.text()).toContain('我想學／想交流')
  })
})
