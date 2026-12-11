import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, setToken, setUnauthorizedHandler } from './http'

function jsonResponse(status: number, body?: unknown): Response {
  if (body === undefined) return new Response(null, { status })
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('api()', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    setUnauthorizedHandler(() => {})
  })

  it('builds the URL from VITE_API_BASE_URL and drops undefined, null and empty query values', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { items: [] }))
    await api('/api/posts', {
      query: { page: 2, q: '', category: undefined, tag: null, flag: false, sort: 'newest' },
    })
    const url = fetchMock.mock.calls[0][0] as string
    expect(url).toBe('http://test/api/posts?page=2&flag=false&sort=newest')
  })

  it('joins array query values with commas', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []))
    await api('/api/users', { query: { slot: ['weekday_day', 'flexible'], mode: [] } })
    expect(fetchMock.mock.calls[0][0]).toBe('http://test/api/users?slot=weekday_day%2Cflexible')
  })

  it('omits the query string when nothing is left', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}))
    await api('/api/health', { query: { q: undefined } })
    expect(fetchMock.mock.calls[0][0]).toBe('http://test/api/health')
  })

  it('sends a JSON body with Content-Type and the bearer token when logged in', async () => {
    setToken('abc')
    fetchMock.mockResolvedValue(jsonResponse(201, { id: 1 }))
    await api('/api/posts', { method: 'POST', body: { title: 't' } })
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ title: 't' }))
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers.Authorization).toBe('Bearer abc')
  })

  it('sends form data without setting Content-Type', async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { url: '/uploads/x.png' }))
    const form = new FormData()
    form.append('file', new Blob(['x']), 'x.png')
    await api('/api/uploads/image', { method: 'POST', form })
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(init.body).toBe(form)
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined()
  })

  it('resolves 204 responses to undefined', async () => {
    fetchMock.mockResolvedValue(jsonResponse(204))
    await expect(api('/api/posts/1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('turns a non-2xx body into an ApiError with code, detail and errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(409, { detail: '此人已是你的連結', code: 'already_connected' }),
    )
    const err = await api('/api/invitations', { method: 'POST' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, code: 'already_connected', detail: '此人已是你的連結' })
  })

  it('keeps validation errors array on 422', async () => {
    const errors = [{ loc: ['body', 'grade'], msg: 'bad' }]
    fetchMock.mockResolvedValue(
      jsonResponse(422, { detail: '輸入資料格式錯誤', code: 'validation_error', errors }),
    )
    const err = (await api('/api/me/profile', { method: 'PATCH' }).catch((e: unknown) => e)) as ApiError
    expect(err.code).toBe('validation_error')
    expect(err.errors).toEqual(errors)
  })

  it('falls back to network_error when an error body cannot be parsed', async () => {
    fetchMock.mockResolvedValue(new Response('<html>502</html>', { status: 502 }))
    const err = (await api('/api/posts').catch((e: unknown) => e)) as ApiError
    expect(err).toMatchObject({ status: 502, code: 'network_error', detail: '連線發生問題，請稍後再試' })
  })

  it('maps a 2xx non-JSON body to ApiError with network_error instead of a raw SyntaxError', async () => {
    fetchMock.mockResolvedValue(new Response('<!doctype html><html></html>', { status: 200 }))
    const err = (await api('/api/posts').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 200, code: 'network_error', detail: '連線發生問題，請稍後再試' })
  })

  it('maps a rejected fetch to ApiError with network_error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const err = (await api('/api/posts').catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('network_error')
  })

  it('calls the unauthorized handler on 401 before throwing', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(jsonResponse(401, { detail: '請先登入', code: 'unauthorized' }))
    await expect(api('/api/auth/me')).rejects.toMatchObject({ status: 401, code: 'unauthorized' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('does not call the unauthorized handler for other errors', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(jsonResponse(404, { detail: '找不到', code: 'not_found' }))
    await expect(api('/api/posts/9')).rejects.toBeInstanceOf(ApiError)
    expect(handler).not.toHaveBeenCalled()
  })
})
