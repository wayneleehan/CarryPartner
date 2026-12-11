import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { changePassword } from '@/api/auth'
import { ApiError } from '@/api/errors'
import ChangePasswordForm from './ChangePasswordForm.vue'

vi.mock('@/api/auth', () => ({
  changePassword: vi.fn(),
}))

let wrapper: VueWrapper | undefined

beforeEach(() => {
  vi.mocked(changePassword).mockReset()
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
})

function fill(values: [string, string, string]): VueWrapper {
  wrapper = mount(ChangePasswordForm)
  const inputs = wrapper.findAll('input')
  values.forEach((v, i) => inputs[i]!.setValue(v))
  return wrapper
}

describe('ChangePasswordForm', () => {
  it('blocks submit when the confirmation does not match and shows the field error', async () => {
    const w = fill(['oldpass1', 'newpass123', 'newpass999'])
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(changePassword).not.toHaveBeenCalled()
    expect(w.text()).toContain('兩次輸入的密碼不一致')
  })

  it('rejects a new password without a digit before calling the API', async () => {
    const w = fill(['oldpass1', 'onlyletters', 'onlyletters'])
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(changePassword).not.toHaveBeenCalled()
    expect(w.text()).toContain('密碼需為 8–72 字，且同時包含英文字母與數字')
  })

  it('submits the current and new password, then clears the fields', async () => {
    vi.mocked(changePassword).mockResolvedValue(undefined)
    const w = fill(['oldpass1', 'newpass123', 'newpass123'])
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(changePassword).toHaveBeenCalledWith({
      current_password: 'oldpass1',
      new_password: 'newpass123',
    })
    const values = w.findAll('input').map((i) => (i.element as HTMLInputElement).value)
    expect(values).toEqual(['', '', ''])
  })

  it('maps wrong_password to the current-password field', async () => {
    vi.mocked(changePassword).mockRejectedValue(
      new ApiError(400, 'wrong_password', '目前密碼錯誤'),
    )
    const w = fill(['oldpass1', 'newpass123', 'newpass123'])
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain('目前密碼不正確')
  })
})
