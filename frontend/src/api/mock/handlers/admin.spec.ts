import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { mockToken } from '../context'
import { MOCK_ADMIN_USERNAMES } from '../admins'
import { getDb } from '../db'
import { U } from '../ids'
import { useMockSession } from '../testing'
import { authMock } from './auth'
import { adminMock } from './admin'
import { usersMock } from './users'
import { discoverMock } from './discover'

async function expectApiError(p: Promise<unknown>, status: number, code: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toMatchObject({ status, code })
}

beforeEach(() => useMockSession())

describe('權限', () => {
  it('非管理員 → 403 forbidden', async () => {
    setToken(mockToken(U.yuki))
    await expectApiError(adminMock.listReports(), 403, 'forbidden')
    await expectApiError(adminMock.resolveReport(1, { action: 'dismiss' }), 403, 'forbidden')
    await expectApiError(adminMock.setUserActive(U.siyu, false), 403, 'forbidden')
  })

  it('未登入 → 401', async () => {
    setToken(null)
    await expectApiError(adminMock.listReports(), 401, 'unauthorized')
  })

  it('demo 是管理員（me.is_admin）；其他人不是', async () => {
    expect((await authMock.fetchMe()).is_admin).toBe(true)
    setToken(mockToken(U.yuki))
    expect((await authMock.fetchMe()).is_admin).toBe(false)
  })
})

describe('listReports', () => {
  it('預設只有待處理，新到舊，含檢舉者／被檢舉者與累計數', async () => {
    const page = await adminMock.listReports()
    expect(page.total).toBe(3)
    expect(page.items.map((r) => r.id)).toEqual([...page.items.map((r) => r.id)].sort((a, b) => b - a))
    const first = page.items.find((r) => r.target.id === U.siyu)!
    expect(first.status).toBe('open')
    expect(first.target_report_count).toBe(2)
    expect(first.target_is_active).toBe(true)
    expect(first.reporter.username).toBeTruthy()
    expect(first.resolved_at).toBeNull()
  })

  it('resolved／dismissed／actioned 篩選', async () => {
    expect((await adminMock.listReports({ status: 'resolved' })).total).toBe(1)
    expect((await adminMock.listReports({ status: 'dismissed' })).total).toBe(1)
    expect((await adminMock.listReports({ status: 'actioned' })).total).toBe(0)
  })

  it('分頁', async () => {
    const p1 = await adminMock.listReports({ page: 1, page_size: 2 })
    const p2 = await adminMock.listReports({ page: 2, page_size: 2 })
    expect(p1.items).toHaveLength(2)
    expect(p2.items).toHaveLength(1)
    expect(p1.total).toBe(3)
    expect((await adminMock.listReports({ page_size: 999 })).page_size).toBe(50)
  })

  it('未知 status → 422', async () => {
    await expectApiError(adminMock.listReports({ status: 'bogus' as never }), 422, 'validation_error')
  })
})

describe('resolveReport', () => {
  const openId = (): number => getDb().reports.find((r) => r.status === 'open' && r.target_user_id === U.siyu)!.id

  it('dismiss：標為 dismissed，備註 trim，帳號不受影響', async () => {
    const out = await adminMock.resolveReport(openId(), { action: 'dismiss', note: '  誤報  ' })
    expect(out).toMatchObject({ status: 'dismissed', resolution_note: '誤報', target_is_active: true })
    expect(out.resolved_at).not.toBeNull()
    expect((await adminMock.listReports()).total).toBe(2)
  })

  it('suspend：停用被檢舉者、標為 actioned；之後該使用者不能登入也不出現在探索', async () => {
    const out = await adminMock.resolveReport(openId(), { action: 'suspend' })
    expect(out).toMatchObject({ status: 'actioned', target_is_active: false })
    setToken(mockToken(U.siyu))
    await expectApiError(usersMock.listBlocks(), 401, 'unauthorized')
    setToken(mockToken(U.yuki))
    const { items } = await discoverMock.searchPeople({ q: 'siyu' })
    expect(items.some((c) => c.id === U.siyu)).toBe(false)
  })

  it('已處理 → 409；找不到 → 404；不合法的 action／過長備註 → 422', async () => {
    const id = openId()
    await expectApiError(adminMock.resolveReport(id, { action: 'bogus' as never }), 422, 'validation_error')
    await expectApiError(adminMock.resolveReport(id, { action: 'dismiss', note: 'x'.repeat(501) }), 422, 'validation_error')
    await expectApiError(adminMock.resolveReport(9999, { action: 'dismiss' }), 404, 'report_not_found')
    await adminMock.resolveReport(id, { action: 'dismiss' })
    await expectApiError(adminMock.resolveReport(id, { action: 'suspend' }), 409, 'report_already_resolved')
  })

  it('不能經由檢舉停用自己', async () => {
    const db = getDb()
    db.reports.push({
      id: 900, reporter_id: U.yuki, target_user_id: U.demo, reason: 'other', detail: '', status: 'open',
      created_at: '2026-01-01T00:00:00', resolved_at: null, resolved_by: null, resolution_note: '',
    })
    await expectApiError(adminMock.resolveReport(900, { action: 'suspend' }), 400, 'cannot_suspend_self')
    expect(db.reports.find((r) => r.id === 900)!.status).toBe('open')
  })
})

describe('不能停用其他管理員', () => {
  function withSecondAdmin(): { reportId: number; restore: () => void } {
    const db = getDb()
    const yuki = db.users.find((u) => u.id === U.yuki)!
    const names = MOCK_ADMIN_USERNAMES as string[]
    names.push(yuki.username)
    db.reports.push({
      id: 901, reporter_id: U.siyu, target_user_id: U.yuki, reason: 'other', detail: '', status: 'open',
      created_at: '2026-01-01T00:00:00', resolved_at: null, resolved_by: null, resolution_note: '',
    })
    return { reportId: 901, restore: () => void names.splice(names.indexOf(yuki.username), 1) }
  }

  it('resolve suspend／setUserActive(false) → 403；檢舉維持 open、帳號仍啟用；恢復與略過不受限', async () => {
    const { reportId, restore } = withSecondAdmin()
    try {
      const db = getDb()
      await expectApiError(adminMock.resolveReport(reportId, { action: 'suspend' }), 403, 'forbidden')
      await expectApiError(adminMock.setUserActive(U.yuki, false), 403, 'forbidden')
      expect(db.reports.find((r) => r.id === reportId)!.status).toBe('open')
      expect(db.users.find((u) => u.id === U.yuki)!.is_active).toBe(true)
      await expect(adminMock.setUserActive(U.yuki, true)).resolves.toBeUndefined()
      expect(await adminMock.resolveReport(reportId, { action: 'dismiss' })).toMatchObject({ status: 'dismissed' })
    } finally {
      restore()
    }
  })

  it('被檢舉者已停用時 suspend 冪等：檢舉標為 actioned、帳號維持停用', async () => {
    const id = getDb().reports.find((r) => r.status === 'open' && r.target_user_id === U.siyu)!.id
    await adminMock.setUserActive(U.siyu, false)
    const out = await adminMock.resolveReport(id, { action: 'suspend' })
    expect(out).toMatchObject({ status: 'actioned', target_is_active: false })
  })
})

describe('setUserActive', () => {
  it('停用後恢復', async () => {
    await adminMock.setUserActive(U.siyu, false)
    expect((await adminMock.listReports()).items.find((r) => r.target.id === U.siyu)!.target_is_active).toBe(false)
    await adminMock.setUserActive(U.siyu, true)
    expect((await adminMock.listReports()).items.find((r) => r.target.id === U.siyu)!.target_is_active).toBe(true)
  })

  it('不能停用自己；找不到 → 404', async () => {
    await expectApiError(adminMock.setUserActive(U.demo, false), 400, 'cannot_suspend_self')
    await expectApiError(adminMock.setUserActive(9999, true), 404, 'user_not_found')
  })
})
