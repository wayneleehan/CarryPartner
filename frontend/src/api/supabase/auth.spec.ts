import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../errors'
import { setSupabaseForTests } from './client'
import { callRpc } from './rpc'
import { authSupabase } from './auth'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

const signOut = vi.fn()

describe('authSupabase', () => {
  beforeEach(() => {
    signOut.mockReset().mockResolvedValue({ error: null })
    vi.mocked(callRpc).mockReset()
    setSupabaseForTests({ auth: { signOut } } as unknown as SupabaseClient)
  })

  it('fetchMe calls api_fetch_me', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 7 })
    await expect(authSupabase.fetchMe()).resolves.toEqual({ id: 7 })
    expect(callRpc).toHaveBeenCalledWith('api_fetch_me')
  })

  it('fetchMe signs out locally on a 401 and rethrows', async () => {
    const err = new ApiError(401, 'profile_missing', '找不到你的帳號資料，請重新登入')
    vi.mocked(callRpc).mockRejectedValue(err)
    await expect(authSupabase.fetchMe()).rejects.toBe(err)
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('fetchMe does not sign out on other errors', async () => {
    vi.mocked(callRpc).mockRejectedValue(new ApiError(0, 'network_error', 'x'))
    await expect(authSupabase.fetchMe()).rejects.toBeInstanceOf(ApiError)
    expect(signOut).not.toHaveBeenCalled()
  })

  it('fetchMe still rethrows the 401 when signOut fails', async () => {
    const err = new ApiError(401, 'unauthorized', '請先登入')
    vi.mocked(callRpc).mockRejectedValue(err)
    signOut.mockRejectedValue(new Error('boom'))
    await expect(authSupabase.fetchMe()).rejects.toBe(err)
  })

  it('logout signs out of supabase', async () => {
    await authSupabase.logout()
    expect(signOut).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['login', () => authSupabase.login({ login: 'a', password: 'b' })],
    ['register', () => authSupabase.register({} as never)],
    ['changePassword', () => authSupabase.changePassword({} as never)],
  ])('%s rejects with 400 not_supported', async (_name, call) => {
    await expect(call()).rejects.toMatchObject({
      status: 400,
      code: 'not_supported',
      detail: '請使用 Google 帳號登入',
    })
  })
})
