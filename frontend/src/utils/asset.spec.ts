import { describe, expect, it, vi } from 'vitest'
import { assetUrl } from './asset'

describe('assetUrl', () => {
  it('returns null for null', () => {
    expect(assetUrl(null)).toBeNull()
  })

  it.each([
    'http://example.com/a.png',
    'https://example.com/a.png',
    'data:image/png;base64,AAAA',
    'blob:http://localhost/123',
    '/demo/avatar-03.jpg',
  ])('passes %s through unchanged', (url) => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.test')
    expect(assetUrl(url)).toBe(url)
  })

  it('prefixes relative upload paths with VITE_API_BASE_URL', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://api.test')
    expect(assetUrl('/uploads/x.png')).toBe('http://api.test/uploads/x.png')
  })
})
