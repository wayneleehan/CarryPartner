import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { mockToken } from '../context'
import { U } from '../ids'
import { useMockSession } from '../testing'
import { pushMock, resetMockPush } from './push'

async function expectApiError(p: Promise<unknown>, status: number, code: string) {
  const err = await p.then(() => null, (e: unknown) => e)
  expect(err).toMatchObject({ status, code })
}
const sub = (n: number) => ({ endpoint: `https://push.test/${n}`, p256dh: 'k', auth: 'a' })

beforeEach(() => {
  useMockSession()
  resetMockPush()
})

describe('pushMock', () => {
  it('未登入 → 401', async () => {
    setToken(null)
    await expectApiError(pushMock.getPushStatus(), 401, 'unauthorized')
  })

  it('新增、同 endpoint 覆蓋、刪除', async () => {
    setToken(mockToken(U.yuki))
    expect(await pushMock.getPushStatus()).toEqual({ count: 0 })
    expect(await pushMock.savePushSubscription(sub(1))).toEqual({ count: 1 })
    expect(await pushMock.savePushSubscription(sub(1))).toEqual({ count: 1 })
    expect(await pushMock.deletePushSubscription('https://push.test/1')).toEqual({ count: 0 })
  })

  it('endpoint 必須 https → 422', async () => {
    setToken(mockToken(U.yuki))
    await expectApiError(pushMock.savePushSubscription({ ...sub(1), endpoint: 'http://push.test/1' }), 422, 'validation_error')
  })

  it('每人最多 10 筆，刪最舊；別人看不到也刪不掉', async () => {
    setToken(mockToken(U.yuki))
    for (let i = 1; i <= 12; i++) await pushMock.savePushSubscription(sub(i))
    expect(await pushMock.getPushStatus()).toEqual({ count: 10 })
    setToken(mockToken(U.siyu))
    expect(await pushMock.getPushStatus()).toEqual({ count: 0 })
    expect(await pushMock.deletePushSubscription('https://push.test/12')).toEqual({ count: 0 })
    setToken(mockToken(U.yuki))
    expect(await pushMock.getPushStatus()).toEqual({ count: 10 })
  })
})
