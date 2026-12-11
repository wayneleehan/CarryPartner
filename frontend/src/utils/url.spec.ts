import { describe, expect, it } from 'vitest'
import { isSafeUrl } from './url'

describe('isSafeUrl', () => {
  it.each(['https://a.test/x', 'http://a.test', 'HTTPS://A.TEST'])('接受 %s', (u) => {
    expect(isSafeUrl(u)).toBe(true)
  })
  it.each(['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', '//a.test', 'a.test', '', null, undefined])(
    '拒絕 %s',
    (u) => {
      expect(isSafeUrl(u as string | null | undefined)).toBe(false)
    },
  )
})
