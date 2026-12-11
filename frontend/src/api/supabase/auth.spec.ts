import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../errors'
import { setSupabaseForTests } from './client'
import { callRpc } from './rpc'
import { authSupabase } from './auth'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

const signOut = vi.fn()
const getSession = vi.fn()
const list = vi.fn()
const remove = vi.fn()

describe('authSupabase', () => {
  beforeEach(() => {
    signOut.mockReset().mockResolvedValue({ error: null })
    vi.mocked(callRpc).mockReset()
    getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: 'u-1' } } } })
    list.mockReset().mockResolvedValue({ data: [], error: null })
    remove.mockReset().mockResolvedValue({ error: null })
    setSupabaseForTests({
      auth: { signOut, getSession },
      storage: { from: () => ({ list, remove }) },
    } as unknown as SupabaseClient)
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

  describe('deleteAccount', () => {
    it('calls the RPC, removes own files except keep_paths, then signs out locally', async () => {
      list.mockResolvedValue({ data: [{ name: 'a.jpg' }, { name: 'b.png' }, { name: 'c.png' }], error: null })
      vi.mocked(callRpc).mockResolvedValue({ keep_paths: ['u-1/b.png'] })
      await authSupabase.deleteAccount('demo')
      expect(list).toHaveBeenCalledWith('u-1', { limit: 100, offset: 0 })
      expect(callRpc).toHaveBeenCalledWith('api_delete_account', { p_confirm: 'demo' })
      expect(remove).toHaveBeenCalledWith(['u-1/a.jpg', 'u-1/c.png'])
      expect(remove.mock.invocationCallOrder[0]).toBeGreaterThan(vi.mocked(callRpc).mock.invocationCallOrder[0])
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('does not touch any file when the RPC fails', async () => {
      list.mockResolvedValue({ data: [{ name: 'a.jpg' }], error: null })
      const err = new ApiError(429, 'rate_limited', 'x')
      vi.mocked(callRpc).mockRejectedValue(err)
      await expect(authSupabase.deleteAccount('demo')).rejects.toBe(err)
      expect(remove).not.toHaveBeenCalled()
      expect(signOut).not.toHaveBeenCalled()
    })

    it('pages through the folder with offset and stops at the page limit', async () => {
      const page = Array.from({ length: 100 }, (_, i) => ({ name: `f${i}.png` }))
      list.mockResolvedValue({ data: page, error: null }) // 永遠回傳滿頁
      vi.mocked(callRpc).mockResolvedValue({ keep_paths: [] })
      await authSupabase.deleteAccount('demo')
      expect(list.mock.calls.map((c) => c[1].offset)).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900])
    })

    it('removes in batches and survives a failing remove', async () => {
      list
        .mockResolvedValueOnce({ data: Array.from({ length: 100 }, (_, i) => ({ name: `a${i}.png` })), error: null })
        .mockResolvedValueOnce({ data: [{ name: 'z.png' }], error: null })
      vi.mocked(callRpc).mockResolvedValue({ keep_paths: [] })
      remove.mockRejectedValue(new Error('boom'))
      await expect(authSupabase.deleteAccount('demo')).resolves.toBeUndefined()
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('skips file removal when keep_paths is missing', async () => {
      list.mockResolvedValue({ data: [{ name: 'a.jpg' }], error: null })
      vi.mocked(callRpc).mockResolvedValue(null)
      await authSupabase.deleteAccount('demo')
      expect(remove).not.toHaveBeenCalled()
      expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    })

    it('still completes when listing fails', async () => {
      list.mockRejectedValue(new Error('boom'))
      vi.mocked(callRpc).mockResolvedValue({ keep_paths: [] })
      await authSupabase.deleteAccount('demo')
      expect(callRpc).toHaveBeenCalledWith('api_delete_account', { p_confirm: 'demo' })
      expect(remove).not.toHaveBeenCalled()
    })

    it('rethrows a 422 and does not sign out', async () => {
      const err = new ApiError(422, 'confirm_mismatch', 'x')
      vi.mocked(callRpc).mockRejectedValue(err)
      await expect(authSupabase.deleteAccount('nope')).rejects.toBe(err)
      expect(signOut).not.toHaveBeenCalled()
    })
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
