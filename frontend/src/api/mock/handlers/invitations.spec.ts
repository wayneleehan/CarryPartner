import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import type { InvitationCreateIn } from '@/api/types'
import { useMockSession } from '../testing'
import { mockToken } from '../context'
import { U } from '../ids'
import { invitationsMock } from './invitations'

async function expectApiError(p: Promise<unknown>, status: number, code: string, detail?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e as { status: number; code: string; detail: string },
  )
  expect(err).not.toBeNull()
  expect(err?.status).toBe(status)
  expect(err?.code).toBe(code)
  if (detail !== undefined) expect(err?.detail).toBe(detail)
}

function body(receiver_id: number, extra: Partial<InvitationCreateIn> = {}): InvitationCreateIn {
  return { receiver_id, purpose: 'skill', message: '你好', ...extra }
}

beforeEach(() => useMockSession())

describe('invitationsMock.sendInvitation', () => {
  it('成功送出時建立 pending 邀請並回傳 Invitation', async () => {
    const inv = await invitationsMock.sendInvitation(body(U.boyu, { purpose: 'project', message: '一起做專案' }))
    expect(inv.status).toBe('pending')
    expect(inv.sender.id).toBe(U.demo)
    expect(inv.receiver.id).toBe(U.boyu)
    expect(inv.purpose).toBe('project')
    expect(inv.message).toBe('一起做專案')
    expect(inv.responded_at).toBeNull()
    expect(inv.post_id).toBeNull()

    const sent = await invitationsMock.listInvitations({ box: 'sent' })
    expect(sent.map((i) => i.receiver.id)).toContain(U.boyu)
  })

  it('邀請自己 → 400 cannot_invite_self', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(U.demo)), 400, 'cannot_invite_self', '不能邀請自己')
  })

  it('對象不存在 → 404 user_not_found', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(9999)), 404, 'user_not_found', '找不到使用者')
  })

  it('已封鎖的對象（浩宇）→ 403 blocked', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(U.haoyu)), 403, 'blocked')
  })

  it('已連結（Yuki）→ 409 already_connected', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(U.yuki)), 409, 'already_connected')
  })

  it('我已送出 pending（冠廷）→ 409 invitation_pending', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(U.guanting)), 409, 'invitation_pending')
  })

  it('Kevin 已邀請我 → 409 reverse_invitation_pending（驗收）', async () => {
    await expectApiError(
      invitationsMock.sendInvitation(body(U.kevin)),
      409,
      'reverse_invitation_pending',
      '對方已經邀請你，請直接接受',
    )
  })

  it('貼文不存在 → 404 post_not_found', async () => {
    await expectApiError(invitationsMock.sendInvitation(body(U.boyu, { post_id: 9999 })), 404, 'post_not_found')
  })

  it('不合法的 purpose → 422 validation_error', async () => {
    const bad = body(U.boyu, { purpose: 'dating' as InvitationCreateIn['purpose'] })
    await expectApiError(invitationsMock.sendInvitation(bad), 422, 'validation_error')
  })

  it('message 超過 500 字 → 422 validation_error', async () => {
    await expectApiError(
      invitationsMock.sendInvitation(body(U.boyu, { message: 'x'.repeat(501) })),
      422,
      'validation_error',
    )
  })

  it('解除連結後可以重新邀請', async () => {
    const conns = await invitationsMock.listConnections()
    const yuki = conns.find((c) => c.user.id === U.yuki)
    expect(yuki).toBeDefined()
    await invitationsMock.removeConnection(yuki!.id)
    const inv = await invitationsMock.sendInvitation(body(U.yuki))
    expect(inv.status).toBe('pending')
  })
})

describe('invitationsMock.listInvitations', () => {
  it('預設 received + pending：Kevin 與 小晴 兩筆，新→舊', async () => {
    const list = await invitationsMock.listInvitations()
    expect(list.map((i) => i.sender.id)).toEqual([U.kevin, U.xiaoyu])
    expect(list.every((i) => i.status === 'pending')).toBe(true)
  })

  it('box=sent 預設 pending：只有送給冠廷的一筆', async () => {
    const list = await invitationsMock.listInvitations({ box: 'sent', status: 'pending' })
    expect(list).toHaveLength(1)
    expect(list[0].receiver.id).toBe(U.guanting)
  })

  it('status=all 包含已處理的邀請', async () => {
    const all = await invitationsMock.listInvitations({ box: 'received', status: 'all' })
    const pending = await invitationsMock.listInvitations({ box: 'received' })
    expect(all.length).toBeGreaterThan(pending.length)
    expect(all.some((i) => i.status === 'accepted')).toBe(true)
  })
})

describe('invitationsMock.acceptInvitation', () => {
  it('接受 Kevin 的邀請：回傳 AcceptOut，雙方連結出現，demo 收到的 pending 剩 1（驗收）', async () => {
    const kevinInv = (await invitationsMock.listInvitations()).find((i) => i.sender.id === U.kevin)!
    const out = await invitationsMock.acceptInvitation(kevinInv.id)

    expect(out.invitation.status).toBe('accepted')
    expect(out.invitation.responded_at).not.toBeNull()
    expect(out.connection.user.id).toBe(U.kevin)
    expect(out.connection.purpose).toBe('course')

    const pending = await invitationsMock.listInvitations()
    expect(pending.map((i) => i.sender.id)).toEqual([U.xiaoyu])

    const mine = await invitationsMock.listConnections()
    expect(mine.map((c) => c.user.id)).toContain(U.kevin)

    setToken(mockToken(U.kevin))
    const kevinSide = await invitationsMock.listConnections()
    expect(kevinSide.map((c) => c.user.id)).toContain(U.demo)
  })

  it('對已處理的邀請再接受 → 409 invitation_not_pending', async () => {
    const kevinInv = (await invitationsMock.listInvitations()).find((i) => i.sender.id === U.kevin)!
    await invitationsMock.acceptInvitation(kevinInv.id)
    await expectApiError(invitationsMock.acceptInvitation(kevinInv.id), 409, 'invitation_not_pending')
  })

  it('不是 receiver 接受 → 404', async () => {
    const sent = (await invitationsMock.listInvitations({ box: 'sent' }))[0]
    await expectApiError(invitationsMock.acceptInvitation(sent.id), 404, 'not_found')
  })
})

describe('invitationsMock.declineInvitation / cancelInvitation', () => {
  it('拒絕小晴的邀請 → declined，只有 receiver 能拒絕', async () => {
    const xiaoyu = (await invitationsMock.listInvitations()).find((i) => i.sender.id === U.xiaoyu)!
    const out = await invitationsMock.declineInvitation(xiaoyu.id)
    expect(out.status).toBe('declined')
    expect(out.responded_at).not.toBeNull()

    await expectApiError(invitationsMock.declineInvitation(xiaoyu.id), 409, 'invitation_not_pending')

    setToken(mockToken(U.xiaoyu))
    const sent = await invitationsMock.listInvitations({ box: 'sent', status: 'all' })
    expect(sent.find((i) => i.id === xiaoyu.id)?.status).toBe('declined')
  })

  it('取消送給冠廷的邀請 → cancelled；非 sender 取消 → 404（驗收）', async () => {
    const sent = (await invitationsMock.listInvitations({ box: 'sent' }))[0]

    setToken(mockToken(U.guanting))
    await expectApiError(invitationsMock.cancelInvitation(sent.id), 404, 'not_found')

    setToken(mockToken(U.demo))
    const out = await invitationsMock.cancelInvitation(sent.id)
    expect(out.status).toBe('cancelled')
    expect(await invitationsMock.listInvitations({ box: 'sent' })).toHaveLength(0)
    await expectApiError(invitationsMock.cancelInvitation(sent.id), 409, 'invitation_not_pending')
  })
})

describe('invitationsMock.listConnections / removeConnection', () => {
  it('列出 demo 的連結（新→舊）且可用 q 比對暱稱', async () => {
    const all = await invitationsMock.listConnections()
    expect(all.length).toBeGreaterThan(0)
    const createdAt = all.map((c) => c.created_at)
    expect([...createdAt].sort().reverse()).toEqual(createdAt)

    const hits = await invitationsMock.listConnections('yuki')
    expect(hits.map((c) => c.user.id)).toEqual([U.yuki])
    expect(await invitationsMock.listConnections('不存在的人')).toEqual([])
  })

  it('解除連結後從列表消失；非當事人解除 → 404（驗收）', async () => {
    const conns = await invitationsMock.listConnections()
    const yuki = conns.find((c) => c.user.id === U.yuki)!

    setToken(mockToken(U.boyu))
    await expectApiError(invitationsMock.removeConnection(yuki.id), 404, 'not_found')

    useMockSession()
    await invitationsMock.removeConnection(yuki.id)
    const after = await invitationsMock.listConnections()
    expect(after.map((c) => c.user.id)).not.toContain(U.yuki)
  })
})
