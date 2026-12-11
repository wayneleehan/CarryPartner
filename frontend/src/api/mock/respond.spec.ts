import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import { setUnauthorizedHandler as setTokenUnauthorized } from '@/api/token'
import { getDb } from './db'
import { cursorPage, fail, paginate, read } from './respond'

describe('respond', () => {
  afterEach(() => {
    setTokenUnauthorized(() => {})
  })

  it('read 回傳複本，改回傳值不影響 db', async () => {
    const tag = await read(() => getDb().tags[0])
    tag.name = '被改掉'
    expect(getDb().tags[0].name).not.toBe('被改掉')
  })

  it('fail 拋出 ApiError，401 會先呼叫 unauthorized handler', () => {
    const handler = vi.fn()
    setTokenUnauthorized(handler)
    let caught: unknown
    try {
      fail(401, 'unauthorized', '請先登入')
    } catch (e) {
      caught = e
    }
    expect(caught).toBeInstanceOf(ApiError)
    expect(caught).toMatchObject({ status: 401, code: 'unauthorized', detail: '請先登入' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('非 401 的 fail 不呼叫 unauthorized handler', () => {
    const handler = vi.fn()
    setTokenUnauthorized(handler)
    expect(() => fail(409, 'event_full', '活動已額滿')).toThrow(ApiError)
    expect(handler).not.toHaveBeenCalled()
  })

  it('read 內拋出的 ApiError 成為 rejection', async () => {
    await expect(
      read(() => fail(404, 'not_found', '找不到')),
    ).rejects.toMatchObject({ status: 404, code: 'not_found' })
  })

  it('paginate 切頁並把 page_size 夾在 1–50', () => {
    const items = Array.from({ length: 45 }, (_, i) => i + 1)
    const p3 = paginate(items, 3, 20)
    expect(p3.items).toEqual([41, 42, 43, 44, 45])
    expect(p3).toMatchObject({ total: 45, page: 3, page_size: 20 })
    const big = paginate(items, 1, 500)
    expect(big.page_size).toBe(50)
    expect(big.items).toHaveLength(45)
  })

  it('paginate 對 NaN 的 page／page_size 使用預設值', () => {
    const items = Array.from({ length: 30 }, (_, i) => i + 1)
    const p = paginate(items, Number.NaN, Number.NaN)
    expect(p).toMatchObject({ page: 1, page_size: 20 })
    expect(p.items).toHaveLength(20)
  })

  it('cursorPage 回傳 id < before_id 中最新的 limit 筆，依 id 遞增', () => {
    const items = Array.from({ length: 50 }, (_, i) => ({ id: i + 1 }))
    const first = cursorPage(items, undefined, 30)
    expect(first.items.map((i) => i.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 21))
    expect(first.has_more).toBe(true)

    const older = cursorPage(items, 21, 5)
    expect(older.items.map((i) => i.id)).toEqual([16, 17, 18, 19, 20])
    expect(older.has_more).toBe(true)

    const oldest = cursorPage(items, 6, 30)
    expect(oldest.items.map((i) => i.id)).toEqual([1, 2, 3, 4, 5])
    expect(oldest.has_more).toBe(false)
  })
})
