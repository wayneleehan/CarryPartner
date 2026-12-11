import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setToken } from '@/api/token'
import type { BadgeType } from '@/api/types'
import { BADGE_META } from '@/constants'
import { mockToken } from '../context'
import { getDb } from '../db'
import { U } from '../ids'
import { useMockSession } from '../testing'
import { usersMock } from './users'

const BADGE_TYPES = Object.keys(BADGE_META) as BadgeType[]

async function expectApiError(p: Promise<unknown>, status: number, code: string, detail?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  )
  expect(err).toMatchObject({ status, code })
  if (detail !== undefined) expect(err).toMatchObject({ detail })
}

function loginAs(id: number): void {
  setToken(mockToken(id))
}

beforeEach(() => useMockSession())

afterEach(() => {
  vi.useRealTimers()
})

describe('usersMock.getProfile', () => {
  it('demo 看已連結的 Yuki：connection.status = connected、match 為 null', async () => {
    const p = await usersMock.getProfile(U.yuki)
    expect(p.id).toBe(U.yuki)
    expect(p.connection.status).toBe('connected')
    expect(p.connection.connection_id).not.toBeNull()
    expect(p.match).toBeNull()
    expect(p.is_blocked_by_me).toBe(false)
  })

  it('看自己：connection.status = self', async () => {
    const p = await usersMock.getProfile(U.demo)
    expect(p.connection.status).toBe('self')
  })

  it('我封鎖的對方（浩宇）仍可查看，is_blocked_by_me = true', async () => {
    const p = await usersMock.getProfile(U.haoyu)
    expect(p.is_blocked_by_me).toBe(true)
  })

  it('對方封鎖我 → 404 user_not_found', async () => {
    loginAs(U.haoyu) // 浩宇被 demo 封鎖，從浩宇的角度看 demo 即為「對方封鎖我」
    await expectApiError(usersMock.getProfile(U.demo), 404, 'user_not_found', '找不到使用者')
  })

  it('不存在的使用者 → 404 user_not_found', async () => {
    await expectApiError(usersMock.getProfile(9999), 404, 'user_not_found')
  })

  it('未登入 → 401 unauthorized', async () => {
    setToken(null)
    await expectApiError(usersMock.getProfile(U.yuki), 401, 'unauthorized', '請先登入')
  })
})

describe('收藏人物', () => {
  it('收藏自己 → 400 cannot_save_self', async () => {
    await expectApiError(usersMock.saveUser(U.demo), 400, 'cannot_save_self', '不能收藏自己')
  })

  it('收藏不存在的人 → 404 user_not_found', async () => {
    await expectApiError(usersMock.saveUser(9999), 404, 'user_not_found')
  })

  it('收藏後出現在 listSavedUsers；重複收藏不重複；取消收藏後消失', async () => {
    const before = (await usersMock.listSavedUsers()).map((u) => u.id)
    expect(before).not.toContain(U.yuki)

    await usersMock.saveUser(U.yuki)
    await usersMock.saveUser(U.yuki)
    const after = (await usersMock.listSavedUsers()).map((u) => u.id)
    expect(after.filter((id) => id === U.yuki)).toHaveLength(1)
    expect(after).toHaveLength(before.length + 1)

    await usersMock.unsaveUser(U.yuki)
    await usersMock.unsaveUser(U.yuki) // 未收藏也回 204
    expect((await usersMock.listSavedUsers()).map((u) => u.id)).toEqual(before)
  })

  it('listSavedUsers 依收藏時間新→舊', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T10:00:00+08:00'))
    await usersMock.saveUser(U.yuki)
    vi.setSystemTime(new Date('2026-12-10T11:00:00+08:00'))
    await usersMock.saveUser(U.kevin)

    const ids = (await usersMock.listSavedUsers()).map((u) => u.id)
    expect(ids.indexOf(U.kevin)).toBeLessThan(ids.indexOf(U.yuki))
    expect(ids.indexOf(U.yuki)).toBeLessThan(ids.indexOf(U.boyu))
  })

  it('demo 的 seed 收藏包含柏宇', async () => {
    const ids = (await usersMock.listSavedUsers()).map((u) => u.id)
    expect(ids).toContain(U.boyu)
    expect((await usersMock.listSavedUsers())[0].is_saved).toBe(true)
  })
})

describe('封鎖', () => {
  it('封鎖自己 → 400 cannot_block_self', async () => {
    await expectApiError(usersMock.blockUser(U.demo), 400, 'cannot_block_self', '不能封鎖自己')
  })

  it('封鎖不存在的人 → 404 user_not_found', async () => {
    await expectApiError(usersMock.blockUser(9999), 404, 'user_not_found')
  })

  it('封鎖 Yuki：連結消失、Profile 回到 none', async () => {
    expect((await usersMock.getProfile(U.yuki)).connection.status).toBe('connected')
    await usersMock.blockUser(U.yuki)
    const p = await usersMock.getProfile(U.yuki)
    expect(p.connection.status).toBe('none')
    expect(p.connection.connection_id).toBeNull()
    expect(p.is_blocked_by_me).toBe(true)
  })

  it('封鎖時取消兩人之間的 pending 邀請（Kevin 的邀請）', async () => {
    const before = getDb().invitations.find((i) => i.sender_id === U.kevin && i.receiver_id === U.demo)
    expect(before?.status).toBe('pending')

    await usersMock.blockUser(U.kevin)

    const after = getDb().invitations.find((i) => i.id === before?.id)
    expect(after?.status).toBe('cancelled')
    expect(after?.responded_at).not.toBeNull()
    expect((await usersMock.getProfile(U.kevin)).connection.status).toBe('none')
  })

  it('封鎖時移除雙方互相收藏', async () => {
    // 柏宇 收藏 demo，demo 也收藏柏宇（seed 已有 demo→柏宇）
    loginAs(U.boyu)
    await usersMock.saveUser(U.demo)
    loginAs(U.demo)

    await usersMock.blockUser(U.boyu)

    const rows = getDb().saved_users.filter(
      (s) => (s.user_id === U.demo && s.target_id === U.boyu) || (s.user_id === U.boyu && s.target_id === U.demo),
    )
    expect(rows).toHaveLength(0)
  })

  it('listBlocks 含浩宇；解除封鎖後消失', async () => {
    expect((await usersMock.listBlocks()).map((u) => u.id)).toContain(U.haoyu)

    await usersMock.unblockUser(U.haoyu)
    expect((await usersMock.listBlocks()).map((u) => u.id)).not.toContain(U.haoyu)
  })

  it('新封鎖的人出現在 listBlocks（新→舊）', async () => {
    await usersMock.blockUser(U.yuki)
    const list = await usersMock.listBlocks()
    expect(list[0].id).toBe(U.yuki)
    expect(list[0]).toMatchObject({ nickname: expect.any(String), username: expect.any(String) })
  })

  it('listBlocks 只回 UserSummary 欄位（不含 email、bio）', async () => {
    await usersMock.blockUser(U.yuki)
    const row = (await usersMock.listBlocks()).find((u) => u.id === U.yuki)
    expect(row).not.toHaveProperty('email')
    expect(row).not.toHaveProperty('bio')
  })
})

describe('檢舉', () => {
  it('檢舉自己 → 400 cannot_report_self', async () => {
    await expectApiError(
      usersMock.reportUser({ target_user_id: U.demo, reason: 'spam' }),
      400,
      'cannot_report_self',
      '不能檢舉自己',
    )
  })

  it('檢舉不存在的人 → 404 user_not_found', async () => {
    await expectApiError(usersMock.reportUser({ target_user_id: 9999, reason: 'spam' }), 404, 'user_not_found')
  })

  it('不合法的原因 → 422 validation_error', async () => {
    const bad = { target_user_id: U.yuki, reason: 'nope' } as unknown as Parameters<typeof usersMock.reportUser>[0]
    await expectApiError(usersMock.reportUser(bad), 422, 'validation_error', '輸入資料格式錯誤')
  })

  it('成功只存檔：回傳 id，reports 新增一筆 open', async () => {
    const before = getDb().reports.length
    const out = await usersMock.reportUser({ target_user_id: U.yuki, reason: 'harassment', detail: '  內容  ' })
    expect(out.id).toBeGreaterThan(0)
    const db = getDb()
    expect(db.reports).toHaveLength(before + 1)
    const row = db.reports.find((r) => r.id === out.id)
    expect(row).toMatchObject({
      reporter_id: U.demo,
      target_user_id: U.yuki,
      reason: 'harassment',
      detail: '內容',
      status: 'open',
    })
  })
})

describe('Badge', () => {
  it('對未連結的柏宇送 badge → 403 not_connected', async () => {
    await expectApiError(
      usersMock.giveBadge(U.boyu, { badge_type: 'helpful' }),
      403,
      'not_connected',
      '建立連結後才能送 badge',
    )
  })

  it('對自己送 badge → 400 cannot_badge_self', async () => {
    await expectApiError(usersMock.giveBadge(U.demo, { badge_type: 'helpful' }), 400, 'cannot_badge_self')
  })

  it('不合法的 badge_type → 422 validation_error', async () => {
    const bad = { badge_type: 'nope' } as unknown as { badge_type: BadgeType }
    await expectApiError(usersMock.giveBadge(U.yuki, bad), 422, 'validation_error')
  })

  it('封鎖的人送 badge → 403 blocked', async () => {
    await expectApiError(usersMock.giveBadge(U.haoyu, { badge_type: 'helpful' }), 403, 'blocked', '目前無法送 badge')
  })

  it('對 Yuki 送新 badge 成功（回傳 BadgeSummary[]），重送 409', async () => {
    const profileBefore = await usersMock.getProfile(U.yuki)
    const given = new Set(profileBefore.badges.filter((b) => b.given_by_me).map((b) => b.badge_type))
    const fresh = BADGE_TYPES.find((t) => !given.has(t))
    expect(fresh).toBeDefined()
    const type = fresh as BadgeType

    const summary = await usersMock.giveBadge(U.yuki, { badge_type: type })
    const hit = summary.find((b) => b.badge_type === type)
    expect(hit).toMatchObject({ given_by_me: true, count: 1, label: BADGE_META[type].label })

    await expectApiError(usersMock.giveBadge(U.yuki, { badge_type: type }), 409, 'badge_already_given')
  })

  it('收回後可以再送同類型', async () => {
    const type: BadgeType = 'humorous'
    await usersMock.giveBadge(U.yuki, { badge_type: type })
    await usersMock.withdrawBadge(U.yuki, type)
    await expect(usersMock.giveBadge(U.yuki, { badge_type: type })).resolves.toBeDefined()
  })

  it('收回沒送過的 badge → 404 not_found', async () => {
    await expectApiError(usersMock.withdrawBadge(U.yuki, 'leader'), 404, 'not_found')
  })

  it('對方隱藏 badge 後，送出者仍不能重送同類型（409）；送出者可收回再送', async () => {
    const type: BadgeType = 'creative'
    await usersMock.giveBadge(U.yuki, { badge_type: type })

    loginAs(U.yuki)
    const yukiBadge = (await usersMock.listMyBadges()).find((b) => b.badge_type === type && b.giver.id === U.demo)
    expect(yukiBadge).toBeDefined()
    await usersMock.hideMyBadge(yukiBadge!.id)

    loginAs(U.demo)
    await expectApiError(usersMock.giveBadge(U.yuki, { badge_type: type }), 409, 'badge_already_given')

    await usersMock.withdrawBadge(U.yuki, type)
    await expect(usersMock.giveBadge(U.yuki, { badge_type: type })).resolves.toBeDefined()
  })
})

describe('我的 Badge（收到的）', () => {
  it('listMyBadges 含隱藏的 badge，依時間新→舊', async () => {
    const list = await usersMock.listMyBadges()
    expect(list).toHaveLength(5)
    expect(list.some((b) => b.hidden)).toBe(true)
    expect(list[0].badge_type).toBe('helpful') // seed 中最新的一筆（-4 天）
    for (let i = 1; i < list.length; i++) {
      expect(list[i - 1].created_at >= list[i].created_at).toBe(true)
    }
  })

  it('隱藏後 badge_count 減少、恢復後回來', async () => {
    const countOf = async () => (await usersMock.getProfile(U.demo)).stats.badge_count
    const reliable = (await usersMock.listMyBadges()).find((b) => b.badge_type === 'reliable')
    expect(reliable).toBeDefined()

    const before = await countOf()
    await usersMock.hideMyBadge(reliable!.id)
    expect(await countOf()).toBe(before - 1)
    expect((await usersMock.listMyBadges()).find((b) => b.id === reliable!.id)?.hidden).toBe(true)

    await usersMock.restoreMyBadge(reliable!.id)
    expect(await countOf()).toBe(before)
    expect((await usersMock.listMyBadges()).find((b) => b.id === reliable!.id)?.hidden).toBe(false)
  })

  it('隱藏不是自己收到的 badge → 404 not_found', async () => {
    const yukiToDemo = getDb().badges.find((b) => b.receiver_id === U.demo)
    loginAs(U.yuki)
    await expectApiError(usersMock.hideMyBadge(yukiToDemo!.id), 404, 'not_found')
  })

  it('Profile.badges 只列 count > 0 的類型，且依 BADGE_TYPES 順序', async () => {
    const p = await usersMock.getProfile(U.demo)
    const order = p.badges.map((b) => BADGE_TYPES.indexOf(b.badge_type))
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(p.badges.every((b) => b.count > 0)).toBe(true)
  })
})
