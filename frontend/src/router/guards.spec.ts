import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Router } from 'vue-router'
import { installGuards } from './guards'
import { useAuthStore } from '@/stores/auth'
import { notifyUnauthorized } from '@/api/token'
import { ApiError } from '@/api/errors'

vi.mock('@/router', () => ({
  default: { currentRoute: { value: { meta: {}, fullPath: '/' } }, push: vi.fn() },
}))
vi.mock('@/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(async () => undefined),
  fetchMe: vi.fn(),
  changePassword: vi.fn(),
}))

type Guard = (to: unknown) => Promise<unknown>

function captureGuards(): { before: Guard; after: (to: unknown) => void } {
  const router = {
    beforeEach: vi.fn(),
    afterEach: vi.fn(),
  }
  installGuards(router as unknown as Router)
  const before = router.beforeEach.mock.calls[0]?.[0] as Guard
  const after = router.afterEach.mock.calls[0]?.[0] as (to: unknown) => void
  return { before, after }
}

const authRoute = { path: '/people', fullPath: '/people', meta: { auth: true, title: '人物' } }
const guestRoute = { path: '/login', fullPath: '/login', meta: { guest: true, title: '登入' } }
const adminRoute = { path: '/admin/reports', fullPath: '/admin/reports', meta: { auth: true, admin: true, title: '檢舉管理' } }
const publicRoute = { path: '/missing', fullPath: '/missing', meta: {} }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('route guards', () => {
  it('sends anonymous users from auth routes to login with redirect', async () => {
    const { before } = captureGuards()
    await expect(before(authRoute)).resolves.toEqual({
      path: '/login',
      query: { redirect: '/people' },
    })
  })

  it('lets anonymous users see guest and public routes', async () => {
    const { before } = captureGuards()
    await expect(before(guestRoute)).resolves.toBe(true)
    await expect(before(publicRoute)).resolves.toBe(true)
  })

  it('sends logged-in users away from guest routes to match', async () => {
    localStorage.setItem('cp_token', 'tok')
    const auth = useAuthStore()
    auth.me = { id: 1 } as never
    const { before } = captureGuards()
    await expect(before(guestRoute)).resolves.toEqual({ path: '/match' })
  })

  it('sends non-admins away from admin routes to /match', async () => {
    const auth = useAuthStore()
    auth.token = 'tok'
    auth.me = { id: 1, is_admin: false } as never
    const { before } = captureGuards()
    await expect(before(adminRoute)).resolves.toEqual({ path: '/match' })
  })

  it('lets admins into admin routes', async () => {
    const auth = useAuthStore()
    auth.token = 'tok'
    auth.me = { id: 1, is_admin: true } as never
    const { before } = captureGuards()
    await expect(before(adminRoute)).resolves.toBe(true)
  })

  it('sends anonymous users on admin routes to login first', async () => {
    const { before } = captureGuards()
    await expect(before(adminRoute)).resolves.toEqual({ path: '/login', query: { redirect: '/admin/reports' } })
  })

  it('loads the current user once for a stored token', async () => {
    localStorage.setItem('cp_token', 'tok')
    const { fetchMe } = await import('@/api/auth')
    vi.mocked(fetchMe).mockResolvedValueOnce({ id: 7, nickname: '小明' } as never)
    const { before } = captureGuards()

    await expect(before(authRoute)).resolves.toBe(true)
    expect(fetchMe).toHaveBeenCalledTimes(1)
    expect(useAuthStore().me).toEqual({ id: 7, nickname: '小明' })
  })

  it('does not log out on an unknown (non-ApiError) failure', async () => {
    localStorage.setItem('cp_token', 'tok')
    const { fetchMe } = await import('@/api/auth')
    vi.mocked(fetchMe).mockRejectedValueOnce(new Error('boom'))
    const auth = useAuthStore()
    const logout = vi.spyOn(auth, 'logout').mockResolvedValue()
    const { before } = captureGuards()

    await expect(before(authRoute)).resolves.toBe(true)
    expect(logout).not.toHaveBeenCalled()
  })

  it('logs out only when the token is rejected (401/403)', async () => {
    localStorage.setItem('cp_token', 'bad')
    const { fetchMe } = await import('@/api/auth')
    vi.mocked(fetchMe).mockRejectedValueOnce(new ApiError(401, 'unauthorized', '請先登入'))
    const auth = useAuthStore()
    const logout = vi.spyOn(auth, 'logout').mockResolvedValue()
    const { before } = captureGuards()
    await before(authRoute)
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('keeps the token and continues on a network error', async () => {
    localStorage.setItem('cp_token', 'tok')
    const { fetchMe } = await import('@/api/auth')
    vi.mocked(fetchMe).mockRejectedValueOnce(new ApiError(0, 'network_error', '連線發生問題，請稍後再試'))
    const auth = useAuthStore()
    const logout = vi.spyOn(auth, 'logout').mockResolvedValue()
    const { before } = captureGuards()
    await expect(before(authRoute)).resolves.toBe(true)
    expect(logout).not.toHaveBeenCalled()
    expect(localStorage.getItem('cp_token')).toBe('tok')
  })

  it('registers the 401 handler before any API call (store created in the guard)', async () => {
    localStorage.setItem('cp_token', 'tok')
    const { fetchMe } = await import('@/api/auth')
    vi.mocked(fetchMe).mockResolvedValueOnce({ id: 1 } as never)
    // 注意：這裡刻意不先呼叫 useAuthStore()，由守衛本身建立 store
    const { before } = captureGuards()
    await before(publicRoute)
    expect(fetchMe).toHaveBeenCalledTimes(1)

    notifyUnauthorized()
    expect(localStorage.getItem('cp_token')).toBeNull()
    expect(useAuthStore().isLoggedIn).toBe(false)
  })

  it('sets the document title after each navigation', () => {
    const { after } = captureGuards()
    after(authRoute)
    expect(document.title).toBe('人物｜嘎哩伴讀')
    after(publicRoute)
    expect(document.title).toBe('嘎哩伴讀')
  })
})
