import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import Modal from './Modal.vue'

let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.style.overflow = ''
})

function pressEscape(): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
}

describe('Modal', () => {
  it('teleports to body, renders the title and slot content', () => {
    wrapper = mount(Modal, {
      props: { open: true, title: '確認刪除' },
      slots: { default: '<p class="probe">內容</p>' },
      attachTo: document.body,
    })
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute('aria-modal')).toBe('true')
    expect(document.querySelector('.modal__title')?.textContent).toBe('確認刪除')
    expect(document.querySelector('.probe')).not.toBeNull()
  })

  it('emits close on Escape', async () => {
    wrapper = mount(Modal, {
      props: { open: true, title: 'T' },
      attachTo: document.body,
    })
    pressEscape()
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('emits close only when pointerdown, pointerup and click all land on the backdrop', async () => {
    wrapper = mount(Modal, {
      props: { open: true, title: 'T' },
      attachTo: document.body,
    })
    const overlay = document.querySelector('.modal') as HTMLElement
    const panel = document.querySelector('.modal__panel') as HTMLElement

    // 在面板內按下、放開與點擊：不關閉
    panel.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    panel.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    panel.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toBeUndefined()

    // 文字選取拖曳：在面板按下、在遮罩放開，click 落在共同祖先（遮罩）上，仍不關閉
    panel.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    overlay.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toBeUndefined()

    // 在遮罩按下、放開、點擊：關閉
    overlay.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    overlay.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    overlay.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('locks body scroll while open and restores it on unmount', () => {
    document.body.style.overflow = 'auto'
    wrapper = mount(Modal, {
      props: { open: true, title: 'T' },
      attachTo: document.body,
    })
    expect(document.body.style.overflow).toBe('hidden')
    wrapper.unmount()
    wrapper = undefined
    expect(document.body.style.overflow).toBe('auto')
  })
})
