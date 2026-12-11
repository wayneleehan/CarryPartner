import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../errors'
import { getSupabase, setSupabaseForTests } from './client'

describe('getSupabase', () => {
  afterEach(() => {
    setSupabaseForTests(null)
    vi.unstubAllEnvs()
  })

  it('throws config_error when the env is missing', () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
    try {
      getSupabase()
      throw new Error('expected throw')
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError)
      expect([(e as ApiError).status, (e as ApiError).code, (e as ApiError).detail]).toEqual([
        0,
        'config_error',
        '尚未設定 Supabase 連線',
      ])
    }
  })

  it('creates the client lazily once and reuses it', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'http://127.0.0.1:54321')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
    const a = getSupabase()
    expect(getSupabase()).toBe(a)
  })
})
