import { afterEach, describe, expect, it } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import Modal from '@/components/ui/Modal.vue'

// 每個測試掛載的浮層；afterEach 統一卸載，避免跨測試殘留焦點陷阱與捲動鎖
let mounted: VueWrapper[] = []

function openModal(title: string): VueWrapper {
  const wrapper = mount(Modal, {
    props: { open: true, title },
    slots: { default: '<button type="button" class="inner-a">A</button><button type="button" class="inner-b">B</button>' },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}

function unmount(wrapper: VueWrapper): void {
  wrapper.unmount()
  mounted = mounted.filter((w) => w !== wrapper)
}

function pressKey(key: string, init: KeyboardEventInit = {}): void {
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
}

function dialogs(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]'))
}

afterEach(() => {
  for (const wrapper of mounted) wrapper.unmount()
  mounted = []
  document.body.style.overflow = ''
})

describe('useFocusTrap stacking', () => {
  it('Escape closes only the top overlay', async () => {
    const outer = openModal('外層')
    await nextTick()
    const inner = openModal('內層')
    await nextTick()

    pressKey('Escape')

    expect(inner.emitted('close')).toHaveLength(1)
    expect(outer.emitted('close')).toBeUndefined()
  })

  it('Tab stays inside the top overlay', async () => {
    openModal('外層')
    const inner = openModal('內層')
    await nextTick()

    const innerPanel = dialogs()[1]!
    const focusables = Array.from(innerPanel.querySelectorAll<HTMLElement>('button'))
    focusables[focusables.length - 1]!.focus()

    pressKey('Tab')

    expect(innerPanel.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).toBe(focusables[0])
    expect(inner.emitted('close')).toBeUndefined()
  })

  it('ignores Escape during IME composition', async () => {
    const wrapper = openModal('T')
    await nextTick()

    pressKey('Escape', { isComposing: true })
    expect(wrapper.emitted('close')).toBeUndefined()

    pressKey('Escape')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('restores focus to the element that was focused before opening', async () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()

    const wrapper = openModal('T')
    await nextTick()
    expect(document.activeElement).not.toBe(trigger)

    unmount(wrapper)
    expect(document.activeElement).toBe(trigger)
    trigger.remove()
  })

  it('body scroll lock is released only after the last overlay closes', async () => {
    document.body.style.overflow = 'scroll'
    const outer = openModal('外層')
    const inner = openModal('內層')
    expect(document.body.style.overflow).toBe('hidden')

    await inner.setProps({ open: false })
    expect(document.body.style.overflow).toBe('hidden')

    await outer.setProps({ open: false })
    expect(document.body.style.overflow).toBe('scroll')
  })
})
