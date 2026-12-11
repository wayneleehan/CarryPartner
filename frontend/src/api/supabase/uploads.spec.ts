import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { setUnauthorizedHandler } from '../token'
import { setSupabaseForTests } from './client'
import { uploadsSupabase } from './uploads'

const upload = vi.fn()
const getPublicUrl = vi.fn()
const from = vi.fn(() => ({ upload, getPublicUrl }))
const getSession = vi.fn()

function file(type: string, size: number, name = 'a'): File {
  return new File([new Uint8Array(size)], name, { type })
}

describe('uploadsSupabase.uploadImage', () => {
  beforeEach(() => {
    upload.mockReset().mockResolvedValue({ data: { path: 'x' }, error: null })
    getPublicUrl.mockReset().mockImplementation((p: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/images/${p}` } }))
    from.mockClear()
    getSession.mockReset().mockResolvedValue({ data: { session: { user: { id: 'uid-123' } } } })
    setUnauthorizedHandler(() => {})
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    setSupabaseForTests({ auth: { getSession }, storage: { from } } as unknown as SupabaseClient)
  })

  it('rejects files over 2MB with 422 invalid_image before touching storage', async () => {
    await expect(uploadsSupabase.uploadImage(file('image/png', 5 * 1024 * 1024))).rejects.toMatchObject({
      status: 422,
      code: 'invalid_image',
    })
    expect(upload).not.toHaveBeenCalled()
  })

  it('rejects gif with 422 invalid_image', async () => {
    await expect(uploadsSupabase.uploadImage(file('image/gif', 10))).rejects.toMatchObject({
      status: 422,
      code: 'invalid_image',
    })
  })

  it('uploads to images/<uid>/<uuid>.png and returns the public url', async () => {
    const out = await uploadsSupabase.uploadImage(file('image/png', 10))
    expect(from).toHaveBeenCalledWith('images')
    const [path, , opts] = upload.mock.calls[0] as [string, File, { contentType: string }]
    expect(path).toMatch(/^uid-123\/[0-9a-f-]{36}\.png$/)
    expect(opts.contentType).toBe('image/png')
    expect(out.url).toBe(`https://x.supabase.co/storage/v1/object/public/images/${path}`)
  })

  it.each([
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
  ])('uses the %s extension .%s', async (type, ext) => {
    await uploadsSupabase.uploadImage(file(type, 10))
    expect((upload.mock.calls[0] as [string])[0]).toMatch(new RegExp(`\\.${ext}$`))
  })

  it.each([413, 415, '413', '415'])('maps storage status %s to invalid_image', async (statusCode) => {
    upload.mockResolvedValue({ data: null, error: { message: 'too big', statusCode } })
    await expect(uploadsSupabase.uploadImage(file('image/png', 10))).rejects.toMatchObject({
      status: 422,
      code: 'invalid_image',
    })
  })

  it('maps other storage errors to a generic 500', async () => {
    upload.mockResolvedValue({ data: null, error: { message: 'db exploded', statusCode: '500' } })
    await expect(uploadsSupabase.uploadImage(file('image/png', 10))).rejects.toMatchObject({
      status: 500,
      detail: '發生錯誤，請稍後再試',
    })
  })

  it('fails with 401 when there is no session', async () => {
    getSession.mockResolvedValue({ data: { session: null } })
    await expect(uploadsSupabase.uploadImage(file('image/png', 10))).rejects.toMatchObject({ status: 401 })
  })
})
