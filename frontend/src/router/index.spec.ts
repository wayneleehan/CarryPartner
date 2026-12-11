import { describe, expect, it } from 'vitest'
import router from '@/router'

describe('router table', () => {
  it('registers /match as an immersive auth route', () => {
    const match = router.getRoutes().find((r) => r.name === 'match')
    expect(match?.path).toBe('/match')
    expect(match?.meta).toMatchObject({ auth: true, title: '配對', immersive: true })
  })

  it('redirects /explore to /match', () => {
    const explore = router.getRoutes().find((r) => r.path === '/explore')
    expect(explore?.redirect).toBe('/match')
  })

  it('hides the tab bar on the chat route only', () => {
    const routes = router.getRoutes()
    expect(routes.find((r) => r.name === 'chat')?.meta.hideTabBar).toBe(true)
    expect(routes.find((r) => r.name === 'messages')?.meta.hideTabBar).toBeUndefined()
  })

  it('registers /admin/reports as an admin-only auth route', () => {
    const r = router.getRoutes().find((x) => x.name === 'admin-reports')
    expect(r?.path).toBe('/admin/reports')
    expect(r?.meta).toMatchObject({ auth: true, admin: true })
  })
})
