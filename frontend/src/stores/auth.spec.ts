import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import * as authApi from '@/api/auth'
import { releasePushSubscription } from '@/utils/push'
import { useAuthStore } from './auth'

vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() } }))
vi.mock('@/api/auth', () => ({ logout: vi.fn(), deleteAccount: vi.fn() }))
vi.mock('@/utils/push', () => ({ releasePushSubscription: vi.fn() }))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(authApi.logout).mockReset().mockResolvedValue(undefined as never)
  vi.mocked(authApi.deleteAccount).mockReset().mockResolvedValue(undefined as never)
  vi.mocked(releasePushSubscription).mockReset().mockResolvedValue()
})

describe('auth store 推播解除訂閱', () => {
  it('logout：先解除訂閱，再呼叫後端登出', async () => {
    await useAuthStore().logout()
    expect(releasePushSubscription).toHaveBeenCalled()
    expect(vi.mocked(releasePushSubscription).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(authApi.logout).mock.invocationCallOrder[0],
    )
  })

  it('logout：後端登出失敗仍清除狀態', async () => {
    vi.mocked(authApi.logout).mockRejectedValue(new Error('x'))
    const auth = useAuthStore()
    await expect(auth.logout()).resolves.toBeUndefined()
    expect(auth.isLoggedIn).toBe(false)
  })

  it('deleteAccount：先解除訂閱，再呼叫刪帳號', async () => {
    await useAuthStore().deleteAccount('DELETE')
    expect(vi.mocked(releasePushSubscription).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(authApi.deleteAccount).mock.invocationCallOrder[0],
    )
    expect(authApi.deleteAccount).toHaveBeenCalledWith('DELETE')
  })
})
