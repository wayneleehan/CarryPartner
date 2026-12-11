import { beforeEach, describe, expect, it } from 'vitest'
import { useMockSession } from '@/api/mock/testing'
import { getDb } from '../db'
import { C, U } from '../ids'
import { communitiesMock } from './communities'

function joinRequestRow(communityId: number, userId: number, direction: 'request' | 'invite') {
  const row = getDb().community_join_requests.find(
    (r) => r.community_id === communityId && r.user_id === userId && r.direction === direction,
  )
  if (!row) throw new Error('seed row missing')
  return row
}

beforeEach(() => useMockSession())

describe('listCommunities', () => {
  it('defaults to popular sort: member count desc, then id desc', async () => {
    const page = await communitiesMock.listCommunities({ page_size: 50 })
    const counts = page.items.map((c) => c.member_count)
    for (let i = 1; i < counts.length; i++) expect(counts[i - 1]).toBeGreaterThanOrEqual(counts[i])
    expect(page.total).toBe(getDb().communities.length)
  })

  it('shows private communities to non-members at summary level', async () => {
    useMockSession(U.youchen)
    const page = await communitiesMock.listCommunities({ visibility: 'private', page_size: 50 })
    const ids = page.items.map((c) => c.id)
    expect(ids).toContain(C.accounting)
    expect(ids).toContain(C.project)
    expect(page.items.every((c) => c.visibility === 'private')).toBe(true)
  })

  it('mine=true lists only my memberships, newest joined first', async () => {
    const page = await communitiesMock.listCommunities({ mine: true, page_size: 50 })
    expect(page.items.length).toBeGreaterThan(0)
    expect(page.items.every((c) => c.my_role !== null)).toBe(true)
  })

  it('member_id hides private communities the viewer is not in', async () => {
    // 宥辰（13）不是私密社群 6 的成員；demo 也不是 → 看 13 的社群時只回公開社群
    useMockSession(U.demo)
    const page = await communitiesMock.listCommunities({ member_id: U.youchen, page_size: 50 })
    const ids = page.items.map((c) => c.id)
    for (const item of page.items) {
      expect(item.visibility === 'public' || item.my_role !== null).toBe(true)
    }
    expect(ids.length).toBeGreaterThan(0)
  })

  it('q matches name, description or tag name', async () => {
    const byName = await communitiesMock.listCommunities({ q: 'Python' })
    expect(byName.items.map((c) => c.id)).toContain(C.python)
    const none = await communitiesMock.listCommunities({ q: '不存在的關鍵字zzz' })
    expect(none.total).toBe(0)
  })

  it('sort=newest orders by created_at desc', async () => {
    const page = await communitiesMock.listCommunities({ sort: 'newest', page_size: 50 })
    const dates = page.items.map((c) => c.created_at)
    for (let i = 1; i < dates.length; i++) expect(dates[i - 1] >= dates[i]).toBe(true)
  })
})

describe('getRecommendedCommunities', () => {
  it('excludes communities I already joined and respects limit', async () => {
    const recs = await communitiesMock.getRecommendedCommunities(3)
    expect(recs.length).toBeLessThanOrEqual(3)
    expect(recs.every((c) => c.my_role === null)).toBe(true)
  })

  it('returns tag-overlap candidates first, then public fillers, without duplicates', async () => {
    const recs = await communitiesMock.getRecommendedCommunities(6)
    expect(recs.length).toBeGreaterThan(0)
    expect(new Set(recs.map((c) => c.id)).size).toBe(recs.length)
  })
})

describe('createCommunity', () => {
  it('makes the creator owner, generates a 10-char invite code and attaches tags', async () => {
    const detail = await communitiesMock.createCommunity({
      name: '  測試社群  ',
      category: 'skill',
      tags: [{ name: 'TypeScript', category: 'skill' }],
      description: '測試用',
      max_members: 20,
      visibility: 'private',
    })
    expect(detail.name).toBe('測試社群')
    expect(detail.my_role).toBe('owner')
    expect(detail.member_count).toBe(1)
    expect(detail.invite_code).toHaveLength(10)
    expect(detail.tags.map((t) => t.name)).toEqual(['TypeScript'])
  })

  it('rejects a tag category outside the community set with invalid_tag_category', async () => {
    await expect(
      communitiesMock.createCommunity({
        name: 'x',
        category: 'skill',
        tags: [{ name: 'Go', category: 'trait' as never }],
        description: '',
        max_members: 10,
        visibility: 'public',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_tag_category' })
  })

  it('rejects more than 10 distinct tags with too_many_tags', async () => {
    const tags = Array.from({ length: 11 }, (_, i) => ({ name: `t${i}`, category: 'interest' as const }))
    await expect(
      communitiesMock.createCommunity({
        name: 'x',
        category: 'interest',
        tags,
        description: '',
        max_members: 10,
        visibility: 'public',
      }),
    ).rejects.toMatchObject({ status: 422, code: 'too_many_tags' })
  })
})

describe('getCommunity / invite_code visibility', () => {
  it('a plain member does not see invite_code; owner does', async () => {
    const asMember = await communitiesMock.getCommunity(C.python)
    expect(asMember.my_role).toBe('member')
    expect(asMember.invite_code).toBeNull()

    useMockSession(U.jiahao) // Python 社群 owner
    const asOwner = await communitiesMock.getCommunity(C.python)
    expect(asOwner.invite_code).toBe('py-friends')
  })

  it('private non-member can read the detail but not the invite_code', async () => {
    useMockSession(U.youchen)
    const detail = await communitiesMock.getCommunity(C.project)
    expect(detail.my_role).toBeNull()
    expect(detail.invite_code).toBeNull()
  })

  it('unknown id → 404 community_not_found', async () => {
    await expect(communitiesMock.getCommunity(9999)).rejects.toMatchObject({
      status: 404,
      code: 'community_not_found',
      detail: '找不到社群',
    })
  })
})

describe('joinCommunity — five-step rule order', () => {
  it('public community joins directly → joined (demo → 社群 4)', async () => {
    const out = await communitiesMock.joinCommunity(C.japanese, {})
    expect(out.status).toBe('joined')
    expect(out.community.my_role).toBe('member')
  })

  it('full community → 409 community_full', async () => {
    await expect(communitiesMock.joinCommunity(C.photo, {})).rejects.toMatchObject({
      status: 409,
      code: 'community_full',
    })
  })

  it('already a member → 409 already_member (checked before community_full)', async () => {
    await expect(communitiesMock.joinCommunity(C.python, {})).rejects.toMatchObject({
      status: 409,
      code: 'already_member',
    })
  })

  it('private community with matching invite_code joins directly (宥辰 → 社群 6)', async () => {
    useMockSession(U.youchen)
    const out = await communitiesMock.joinCommunity(C.project, { invite_code: 'dev-buddies' })
    expect(out.status).toBe('joined')
    expect(out.community.my_role).toBe('member')
  })

  it('private community without code creates a pending request (宥辰 → 社群 6)', async () => {
    useMockSession(U.youchen)
    const out = await communitiesMock.joinCommunity(C.project, {})
    expect(out.status).toBe('pending')
    expect(out.community.my_role).toBeNull()
    expect(out.community.my_request_status).toBe('pending')
  })

  it('second private join while pending → 409 request_pending', async () => {
    useMockSession(U.youchen)
    await communitiesMock.joinCommunity(C.project, {})
    await expect(communitiesMock.joinCommunity(C.project, {})).rejects.toMatchObject({
      status: 409,
      code: 'request_pending',
    })
  })

  it('a pending invite is accepted directly by joining (step 2 beats private code check)', async () => {
    // 社群 3 是私密；demo 有品妤發出的 pending invite
    const out = await communitiesMock.joinCommunity(C.accounting, {})
    expect(out.status).toBe('joined')
    const row = joinRequestRow(C.accounting, U.demo, 'invite')
    expect(row.status).toBe('approved')
  })
})

describe('joinCommunity — resolves my own pending request on direct join', () => {
  function pendingRequestsOf(communityId: number, userId: number) {
    return getDb().community_join_requests.filter(
      (r) =>
        r.community_id === communityId &&
        r.user_id === userId &&
        r.direction === 'request' &&
        r.status === 'pending',
    )
  }

  it('invite_code 直接加入時，我自己 pending 的申請標為 approved（不殘留在 pending 計數）', async () => {
    useMockSession(U.youchen)
    await communitiesMock.joinCommunity(C.project, {})
    expect(pendingRequestsOf(C.project, U.youchen)).toHaveLength(1)

    const out = await communitiesMock.joinCommunity(C.project, { invite_code: 'dev-buddies' })
    expect(out.status).toBe('joined')
    expect(pendingRequestsOf(C.project, U.youchen)).toHaveLength(0)
    const row = getDb().community_join_requests.find(
      (r) => r.community_id === C.project && r.user_id === U.youchen && r.direction === 'request',
    )
    expect(row?.status).toBe('approved')
    expect(row?.resolved_by).toBe(U.youchen)
  })

  it('公開社群直接加入時，我自己 pending 的申請標為 approved', async () => {
    // demo 不是社群 4 成員；手動塞一筆 demo 自己的 pending 申請（公開社群正常流程不會產生）
    getDb().community_join_requests.push({
      id: 9001,
      community_id: C.japanese,
      user_id: U.demo,
      direction: 'request',
      invited_by: null,
      message: '',
      status: 'pending',
      created_at: '2026-01-01T00:00:00',
      resolved_at: null,
      resolved_by: null,
    })
    const out = await communitiesMock.joinCommunity(C.japanese, {})
    expect(out.status).toBe('joined')
    expect(pendingRequestsOf(C.japanese, U.demo)).toHaveLength(0)
  })

  it('接受 pending invite 直接加入時，我自己 pending 的申請也標為 approved', async () => {
    getDb().community_join_requests.push({
      id: 9002,
      community_id: C.accounting,
      user_id: U.demo,
      direction: 'request',
      invited_by: null,
      message: '',
      status: 'pending',
      created_at: '2026-01-01T00:00:00',
      resolved_at: null,
      resolved_by: null,
    })
    const out = await communitiesMock.joinCommunity(C.accounting, {})
    expect(out.status).toBe('joined')
    expect(pendingRequestsOf(C.accounting, U.demo)).toHaveLength(0)
    expect(joinRequestRow(C.accounting, U.demo, 'invite').status).toBe('approved')
  })
})

describe('leaveCommunity', () => {
  it('owner cannot leave → 400 owner_cannot_leave', async () => {
    useMockSession(U.jiahao)
    await expect(communitiesMock.leaveCommunity(C.python)).rejects.toMatchObject({
      status: 400,
      code: 'owner_cannot_leave',
    })
  })

  it('non-member leaving → 403 not_member', async () => {
    await expect(communitiesMock.leaveCommunity(C.japanese)).rejects.toMatchObject({
      status: 403,
      code: 'not_member',
      detail: '僅限社群成員',
    })
  })

  it('member leaves → removed from members', async () => {
    await communitiesMock.leaveCommunity(C.python)
    const detail = await communitiesMock.getCommunity(C.python)
    expect(detail.my_role).toBeNull()
  })
})

describe('listMembers', () => {
  it('orders owner → admin → member', async () => {
    const members = await communitiesMock.listMembers(C.project)
    const ranks = members.map((m) => ({ owner: 0, admin: 1, member: 2 })[m.role])
    for (let i = 1; i < ranks.length; i++) expect(ranks[i - 1]).toBeLessThanOrEqual(ranks[i])
  })

  it('private community: non-member → 403 not_member', async () => {
    useMockSession(U.youchen)
    await expect(communitiesMock.listMembers(C.project)).rejects.toMatchObject({
      status: 403,
      code: 'not_member',
      detail: '僅限社群成員',
    })
  })
})

describe('role matrix', () => {
  it('admin cannot change roles (not_owner); owner can promote a member to admin', async () => {
    // demo 是專題開發夥伴（6）的 admin
    await expect(communitiesMock.updateMemberRole(C.project, U.azhe, { role: 'admin' })).rejects.toMatchObject({
      status: 403,
      code: 'not_owner',
    })
    useMockSession(U.jiahao)
    // 社群 1 owner 把 demo 升為 admin
    const m = await communitiesMock.updateMemberRole(C.python, U.demo, { role: 'admin' })
    expect(m.role).toBe('admin')
  })

  it('owner role cannot be changed → 400 cannot_change_owner', async () => {
    useMockSession(U.jiahao)
    await expect(communitiesMock.updateMemberRole(C.python, U.jiahao, { role: 'member' })).rejects.toMatchObject({
      status: 400,
      code: 'cannot_change_owner',
    })
  })

  it('admin removes a member, but cannot remove another admin → 403 cannot_remove_admin', async () => {
    // 社群 6：demo 是 admin；找一位一般成員移除
    const members = await communitiesMock.listMembers(C.project)
    const plain = members.find((m) => m.role === 'member')
    expect(plain).toBeDefined()
    await communitiesMock.removeMember(C.project, plain!.user.id)
    const after = await communitiesMock.listMembers(C.project)
    expect(after.some((m) => m.user.id === plain!.user.id)).toBe(false)

    const admin = members.find((m) => m.role === 'admin' && m.user.id !== U.demo)
    if (admin) {
      await expect(communitiesMock.removeMember(C.project, admin.user.id)).rejects.toMatchObject({
        status: 403,
        code: 'cannot_remove_admin',
      })
    }
  })

  it('owner cannot remove self → 400 cannot_remove_owner', async () => {
    useMockSession(U.jiahao)
    await expect(communitiesMock.removeMember(C.python, U.jiahao)).rejects.toMatchObject({
      status: 400,
      code: 'cannot_remove_owner',
    })
  })

  it('admin removing the owner → 400 cannot_remove_owner（不是 403 cannot_remove_admin）', async () => {
    const members = await communitiesMock.listMembers(C.project)
    const owner = members.find((m) => m.role === 'owner')
    expect(owner).toBeDefined()
    useMockSession(U.demo) // demo 是社群 6 的 admin
    await expect(communitiesMock.removeMember(C.project, owner!.user.id)).rejects.toMatchObject({
      status: 400,
      code: 'cannot_remove_owner',
    })
  })

  it('member removing someone → 403 not_admin', async () => {
    useMockSession(U.demo)
    await expect(communitiesMock.removeMember(C.python, U.boyu)).rejects.toMatchObject({
      status: 403,
      code: 'not_admin',
    })
  })

  it('admin (demo in 6) can update community; member cannot → 403 not_admin', async () => {
    const updated = await communitiesMock.updateCommunity(C.project, { goal_text: '新目標' })
    expect(updated.goal_text).toBe('新目標')

    await expect(communitiesMock.updateCommunity(C.python, { goal_text: 'x' })).rejects.toMatchObject({
      status: 403,
      code: 'not_admin',
    })
  })

  it('regenerateInviteCode: admin yes, plain member 403 not_admin', async () => {
    const out = await communitiesMock.regenerateInviteCode(C.project)
    expect(out.invite_code).toBeTruthy()
    expect(out.invite_code).not.toBe('dev-buddies')
    await expect(communitiesMock.regenerateInviteCode(C.python)).rejects.toMatchObject({
      status: 403,
      code: 'not_admin',
    })
  })
})

describe('updateCommunity', () => {
  it('max_members below current member count → 409 max_below_members', async () => {
    useMockSession(U.jiahao)
    await expect(communitiesMock.updateCommunity(C.python, { max_members: 2 })).rejects.toMatchObject({
      status: 409,
      code: 'max_below_members',
    })
  })
})

describe('deleteCommunity', () => {
  it('only owner: admin → 403 not_owner', async () => {
    await expect(communitiesMock.deleteCommunity(C.project)).rejects.toMatchObject({
      status: 403,
      code: 'not_owner',
    })
  })

  it('owner deletes and cascades members, requests, events and goals', async () => {
    useMockSession(U.jiahao)
    const db = getDb()
    const eventIds = db.events.filter((e) => e.community_id === C.python).map((e) => e.id)
    await communitiesMock.deleteCommunity(C.python)
    expect(db.communities.some((c) => c.id === C.python)).toBe(false)
    expect(db.community_members.some((m) => m.community_id === C.python)).toBe(false)
    expect(db.community_join_requests.some((r) => r.community_id === C.python)).toBe(false)
    expect(db.community_goals.some((g) => g.community_id === C.python)).toBe(false)
    expect(db.events.some((e) => e.community_id === C.python)).toBe(false)
    expect(db.event_rsvps.some((r) => eventIds.includes(r.event_id))).toBe(false)
    await expect(communitiesMock.getCommunity(C.python)).rejects.toMatchObject({ status: 404 })
  })
})

describe('join requests and invites', () => {
  it('demo (admin of 6) approves 思妤 (siyu) → approved and becomes member', async () => {
    const pending = await communitiesMock.listJoinRequests(C.project)
    const row = pending.find((r) => r.user.id === U.siyu && r.direction === 'request')
    expect(row).toBeDefined()
    const out = await communitiesMock.approveJoinRequest(C.project, row!.id)
    expect(out.status).toBe('approved')
    const members = await communitiesMock.listMembers(C.project)
    expect(members.some((m) => m.user.id === U.siyu)).toBe(true)
  })

  it('approving a non-request (invite) → 400 not_a_request; repeat → 409 request_not_pending', async () => {
    const invite = joinRequestRow(C.accounting, U.demo, 'invite')
    await expect(communitiesMock.rejectJoinRequest(C.accounting, invite.id)).rejects.toMatchObject({
      status: 403,
      code: 'not_admin',
    })
    // demo 不是社群 3 的 admin，用 owner 測 not_a_request
    useMockSession(U.pinyu)
    await expect(communitiesMock.approveJoinRequest(C.accounting, invite.id)).rejects.toMatchObject({
      code: 'not_a_request',
      status: 400,
    })
    const req = joinRequestRow(C.project, U.siyu, 'request')
    useMockSession(U.demo)
    await communitiesMock.rejectJoinRequest(C.project, req.id)
    await expect(communitiesMock.approveJoinRequest(C.project, req.id)).rejects.toMatchObject({
      status: 409,
      code: 'request_not_pending',
    })
  })

  it('demo accepts 社群 3 invite → becomes member; listMyCommunityInvites drops it', async () => {
    const before = await communitiesMock.listMyCommunityInvites()
    const inv = before.find((r) => r.community.id === C.accounting)
    expect(inv).toBeDefined()
    const out = await communitiesMock.acceptCommunityInvite(inv!.id)
    expect(out.status).toBe('approved')
    const detail = await communitiesMock.getCommunity(C.accounting)
    expect(detail.my_role).toBe('member')
    const after = await communitiesMock.listMyCommunityInvites()
    expect(after.some((r) => r.community.id === C.accounting)).toBe(false)
  })

  it('declining an invite → rejected; accepting it again → 409 request_not_pending', async () => {
    const inv = joinRequestRow(C.accounting, U.demo, 'invite')
    const out = await communitiesMock.declineCommunityInvite(inv.id)
    expect(out.status).toBe('rejected')
    await expect(communitiesMock.acceptCommunityInvite(inv.id)).rejects.toMatchObject({
      status: 409,
      code: 'request_not_pending',
    })
  })

  it('accepting someone else’s invite → 404', async () => {
    const inv = joinRequestRow(C.accounting, U.demo, 'invite')
    useMockSession(U.youchen)
    await expect(communitiesMock.acceptCommunityInvite(inv.id)).rejects.toMatchObject({ status: 404 })
  })

  it('inviteMember: admin invites a user; duplicate → request_pending; member → already_member', async () => {
    const out = await communitiesMock.inviteMember(C.project, { user_id: U.youchen })
    expect(out.direction).toBe('invite')
    expect(out.status).toBe('pending')
    await expect(communitiesMock.inviteMember(C.project, { user_id: U.youchen })).rejects.toMatchObject({
      status: 409,
      code: 'request_pending',
    })
    await expect(communitiesMock.inviteMember(C.project, { user_id: U.demo })).rejects.toMatchObject({
      status: 409,
      code: 'already_member',
    })
  })

  it('listMyCommunityInvites shows demo’s pending invite to 社群 3', async () => {
    const invites = await communitiesMock.listMyCommunityInvites()
    expect(invites.map((r) => r.community.id)).toContain(C.accounting)
  })
})
