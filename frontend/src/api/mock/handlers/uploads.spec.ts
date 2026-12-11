import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { useMockSession } from '../testing'
import { uploadsMock } from './uploads'

const MB = 1024 * 1024

describe('uploadsMock.uploadImage', () => {
  beforeEach(() => {
    useMockSession()
  })

  it('JPG／PNG／WebP 在 2MB 內 → 回傳 data: URL', async () => {
    const png = new File(['png-bytes'], 'a.png', { type: 'image/png' })
    const jpg = new File(['jpg-bytes'], 'b.jpg', { type: 'image/jpeg' })
    const webp = new File(['webp-bytes'], 'c.webp', { type: 'image/webp' })

    const out = await uploadsMock.uploadImage(png)
    expect(out.url.startsWith('data:image/png;base64,')).toBe(true)
    expect((await uploadsMock.uploadImage(jpg)).url).toMatch(/^data:image\/jpeg;base64,/)
    expect((await uploadsMock.uploadImage(webp)).url).toMatch(/^data:image\/webp;base64,/)
  })

  it('型別不支援（text/plain）→ 422 invalid_image', async () => {
    const txt = new File(['hello'], 'a.txt', { type: 'text/plain' })
    await expect(uploadsMock.uploadImage(txt)).rejects.toMatchObject({
      status: 422,
      code: 'invalid_image',
      detail: '僅支援 JPG／PNG／WebP，且不超過 2MB',
    })
  })

  it('超過 2MB → 422 invalid_image；剛好 2MB 可以', async () => {
    const tooBig = new File([new Uint8Array(2 * MB + 1)], 'big.png', { type: 'image/png' })
    await expect(uploadsMock.uploadImage(tooBig)).rejects.toMatchObject({
      status: 422,
      code: 'invalid_image',
    })
    const exact = new File([new Uint8Array(2 * MB)], 'edge.png', { type: 'image/png' })
    await expect(uploadsMock.uploadImage(exact)).resolves.toMatchObject({
      url: expect.stringMatching(/^data:image\/png;base64,/),
    })
  })

  it('未登入 → 401 unauthorized', async () => {
    setToken(null)
    const png = new File(['x'], 'a.png', { type: 'image/png' })
    await expect(uploadsMock.uploadImage(png)).rejects.toMatchObject({
      status: 401,
      code: 'unauthorized',
    })
  })
})
