import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiMode, isMockMode, pickImpl } from './mode'

describe('isMockMode (legacy VITE_USE_MOCK)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('is mock when VITE_USE_MOCK is unset', () => {
    vi.unstubAllEnvs()
    expect(isMockMode()).toBe(true)
  })

  it('is real API only when VITE_USE_MOCK is the string false', () => {
    vi.stubEnv('VITE_USE_MOCK', 'false')
    expect(isMockMode()).toBe(false)
  })

  it('treats any other value as mock', () => {
    vi.stubEnv('VITE_USE_MOCK', 'true')
    expect(isMockMode()).toBe(true)
  })
})

describe('apiMode', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each(['mock', 'http', 'supabase'] as const)('honours VITE_API_MODE=%s', (mode) => {
    vi.stubEnv('VITE_API_MODE', mode)
    expect(apiMode()).toBe(mode)
  })

  it('VITE_API_MODE wins over the legacy VITE_USE_MOCK', () => {
    vi.stubEnv('VITE_USE_MOCK', 'false')
    vi.stubEnv('VITE_API_MODE', 'mock')
    expect(apiMode()).toBe('mock')
  })

  it('falls back to the legacy rule when VITE_API_MODE is unset or empty', () => {
    vi.stubEnv('VITE_API_MODE', '')
    vi.stubEnv('VITE_USE_MOCK', 'false')
    expect(apiMode()).toBe('http')
    vi.stubEnv('VITE_USE_MOCK', 'true')
    expect(apiMode()).toBe('mock')
  })

  it('treats an unknown VITE_API_MODE as mock', () => {
    vi.stubEnv('VITE_API_MODE', 'firebase')
    vi.stubEnv('VITE_USE_MOCK', 'false')
    expect(apiMode()).toBe('mock')
  })

  it('isMockMode is true only in mock mode', () => {
    vi.stubEnv('VITE_API_MODE', 'supabase')
    expect(isMockMode()).toBe(false)
    vi.stubEnv('VITE_API_MODE', 'mock')
    expect(isMockMode()).toBe(true)
  })
})

describe('pickImpl', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns the implementation for the active mode', () => {
    const impls = { mock: 'm', http: 'h', supabase: 's' }
    vi.stubEnv('VITE_API_MODE', 'supabase')
    expect(pickImpl(impls)).toBe('s')
    vi.stubEnv('VITE_API_MODE', 'http')
    expect(pickImpl(impls)).toBe('h')
    vi.stubEnv('VITE_API_MODE', 'mock')
    expect(pickImpl(impls)).toBe('m')
  })
})
