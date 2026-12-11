import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ChatComposer from './ChatComposer.vue'

function pressEnter(el: HTMLTextAreaElement, init: KeyboardEventInit = {}): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init })
  el.dispatchEvent(ev)
  return ev
}

describe('ChatComposer', () => {
  it('sends on Enter and clears the draft', async () => {
    const wrapper = mount(ChatComposer)
    const el = wrapper.find('textarea').element as HTMLTextAreaElement
    await wrapper.find('textarea').setValue('  哈囉  ')
    pressEnter(el)
    expect(wrapper.emitted('send')).toEqual([['哈囉']])
    await wrapper.vm.$nextTick()
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
  })

  it('does not send while an IME composition is active', async () => {
    const wrapper = mount(ChatComposer)
    const el = wrapper.find('textarea').element as HTMLTextAreaElement
    await wrapper.find('textarea').setValue('注音')
    pressEnter(el, { isComposing: true })
    expect(wrapper.emitted('send')).toBeUndefined()
  })

  it('keeps Shift+Enter as a line break', async () => {
    const wrapper = mount(ChatComposer)
    const el = wrapper.find('textarea').element as HTMLTextAreaElement
    await wrapper.find('textarea').setValue('第一行')
    const ev = pressEnter(el, { shiftKey: true })
    expect(ev.defaultPrevented).toBe(false)
    expect(wrapper.emitted('send')).toBeUndefined()
  })

  it('is disabled with the reason when the peer cannot receive messages', () => {
    const wrapper = mount(ChatComposer, {
      props: { disabled: true, disabledReason: '你們目前沒有連結，無法傳送訊息' },
    })
    expect(wrapper.find('textarea').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('你們目前沒有連結，無法傳送訊息')
  })
})
