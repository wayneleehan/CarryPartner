import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../errors'
import { setUnauthorizedHandler } from '../token'
import { setSupabaseForTests } from './client'
import { callRpc } from './rpc'

const rpc = vi.fn()
const unauthorized = vi.fn()

function pgError(over: Record<string, unknown>) {
  return { data: null, status: 400, error: { code: '', message: '', details: '', hint: '', ...over } }
}

async function catchError(p: Promise<unknown>): Promise<ApiError> {
  try {
    await p
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected rejection')
}

describe('callRpc', () => {
  beforeEach(() => {
    rpc.mockReset()
    unauthorized.mockReset()
    setUnauthorizedHandler(unauthorized)
    setSupabaseForTests({ rpc } as unknown as SupabaseClient)
    vi.spyOn(console, 'debug').mockImplementation(() => {})
  })
  afterEach(() => {
    setSupabaseForTests(null)
    vi.restoreAllMocks()
  })

  it('returns data and forwards the function name and args', async () => {
    rpc.mockResolvedValue({ data: { id: 1 }, error: null, status: 200 })
    await expect(callRpc('api_get_profile', { p_id: 1 })).resolves.toEqual({ id: 1 })
    expect(rpc).toHaveBeenCalledWith('api_get_profile', { p_id: 1 })
  })

  it('maps P0001 with a 3-digit hint to ApiError(status, code, detail)', async () => {
    rpc.mockResolvedValue(
      pgError({ code: 'P0001', message: 'invitation_pending', details: '已有待處理的邀請', hint: '409' }),
    )
    const err = await catchError(callRpc('api_send_invitation', {}))
    expect(err).toBeInstanceOf(ApiError)
    expect([err.status, err.code, err.detail]).toEqual([409, 'invitation_pending', '已有待處理的邀請'])
    expect(unauthorized).not.toHaveBeenCalled()
  })

  it('treats a P0001 401 (require_me) as unauthorized and notifies', async () => {
    rpc.mockResolvedValue(pgError({ code: 'P0001', message: 'unauthorized', details: '請先登入', hint: '401' }))
    const err = await catchError(callRpc('api_fetch_me'))
    expect([err.status, err.code]).toEqual([401, 'unauthorized'])
    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it.each(['22P02', '22003', '23514', '22001', '23502'])('maps %s to 422 validation_error', async (code) => {
    rpc.mockResolvedValue(pgError({ code, message: 'invalid input syntax for type bigint: "x"' }))
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code, err.detail]).toEqual([422, 'validation_error', '輸入資料格式錯誤'])
  })

  it.each(['PGRST301', 'PGRST302'])('maps %s to 401 and notifies', async (code) => {
    rpc.mockResolvedValue(pgError({ code, message: 'JWT expired' }))
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code, err.detail]).toEqual([401, 'unauthorized', '請先登入'])
    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it('maps an HTTP 401 response to unauthorized and notifies', async () => {
    rpc.mockResolvedValue({ data: null, status: 401, error: { code: '', message: 'nope', details: '', hint: '' } })
    const err = await catchError(callRpc('api_x'))
    expect(err.status).toBe(401)
    expect(unauthorized).toHaveBeenCalledTimes(1)
  })

  it('maps a thrown fetch failure to network_error', async () => {
    rpc.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code, err.detail]).toEqual([0, 'network_error', '連線發生問題，請稍後再試'])
  })

  it('maps a status-0 error result (postgrest fetch failure) to network_error', async () => {
    rpc.mockResolvedValue({ data: null, status: 0, error: { code: '', message: 'TypeError: Failed to fetch', details: '', hint: '' } })
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code]).toEqual([0, 'network_error'])
  })

  it('maps status 0 to network_error even when the error carries a code', async () => {
    rpc.mockResolvedValue({ data: null, status: 0, error: { code: 'ECONNRESET', message: 'x', details: '', hint: '' } })
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code]).toEqual([0, 'network_error'])
  })

  it('maps unknown errors to 500 without leaking the raw message', async () => {
    rpc.mockResolvedValue(pgError({ code: '42P01', message: 'relation "public.secret" does not exist', details: 'x' }))
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code, err.detail]).toEqual([500, 'error', '發生錯誤，請稍後再試'])
    expect(JSON.stringify(err.detail)).not.toContain('secret')
    expect(console.debug).toHaveBeenCalled()
  })

  it('does not trust a P0001 without a 3-digit hint', async () => {
    rpc.mockResolvedValue(pgError({ code: 'P0001', message: 'boom', details: 'raw', hint: '' }))
    const err = await catchError(callRpc('api_x'))
    expect([err.status, err.code, err.detail]).toEqual([500, 'error', '發生錯誤，請稍後再試'])
  })
})
