import { describe, expect, it } from 'vitest'
import {
  confirmError,
  emailError,
  nicknameError,
  passwordError,
  usernameError,
} from './rules'

describe('auth rules', () => {
  it('validates username format (3–30 英數底線)', () => {
    expect(usernameError('')).toBe('請輸入帳號')
    expect(usernameError('ab')).not.toBe('')
    expect(usernameError('a'.repeat(31))).not.toBe('')
    expect(usernameError('bad-name')).not.toBe('')
    expect(usernameError('demo_01')).toBe('')
  })

  it('validates email loosely and requires a value', () => {
    expect(emailError('')).toBe('請輸入 Email')
    expect(emailError('nope')).toBe('請輸入有效的 Email')
    expect(emailError(' a@b.co ')).toBe('')
  })

  it('validates nickname length 1–30', () => {
    expect(nicknameError('   ')).not.toBe('')
    expect(nicknameError('小明')).toBe('')
    expect(nicknameError('字'.repeat(31))).not.toBe('')
  })

  it('requires 8–72 chars with at least one letter and one digit', () => {
    expect(passwordError('')).toBe('請輸入密碼')
    expect(passwordError('abc12')).not.toBe('')
    expect(passwordError('abcdefgh')).not.toBe('')
    expect(passwordError('12345678')).not.toBe('')
    expect(passwordError('abcdefg1')).toBe('')
    // 72 bytes 上限：每個中文字 3 bytes；'a1' + 23 字 = 71 bytes，+ 24 字 = 74 bytes
    expect(passwordError('a1' + '中'.repeat(23))).toBe('')
    expect(passwordError('a1' + '中'.repeat(24))).not.toBe('')
  })

  it('checks password confirmation', () => {
    expect(confirmError('abcdefg1', '')).toBe('請再輸入一次密碼')
    expect(confirmError('abcdefg1', 'abcdefg2')).toBe('兩次輸入的密碼不一致')
    expect(confirmError('abcdefg1', 'abcdefg1')).toBe('')
  })
})
