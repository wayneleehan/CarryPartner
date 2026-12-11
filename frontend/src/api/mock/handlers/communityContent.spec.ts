import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMockSession } from '../testing'
import { getDb } from '../db'
import { resetBus, subscribe } from '../bus'
import { C, U } from '../ids'
import { communityContentMock as api } from './communityContent'

async function errorOf(p: Promise<unknown>): Promise<{ status: number; code: string }> {
  try {
    await p
  } catch (e) {
    const err = e as { status: number; code: string }
    return { status: err.status, code: err.code }
  }
  throw new Error('expected rejection')
}

beforeEach(() => {
  vi.useFakeTimers()
  useMockSession()
})

afterEach(() => {
  resetBus()
  vi.useRealTimers()
})

describe('公告 announcements', () => {
  it('置頂優先，其餘依新→舊', async () => {
    const list = await api.listAnnouncements(C.python)
    expect(list.length).toBeGreaterThan(0)
    const firstUnpinned = list.findIndex((a) => !a.is_pinned)
    const lastPinned = list.map((a) => a.is_pinned).lastIndexOf(true)
    if (firstUnpinned !== -1 && lastPinned !== -1) expect(lastPinned).toBeLessThan(firstUnpinned)
    const unpinned = list.filter((a) => !a.is_pinned)
    for (let i = 1; i < unpinned.length; i++) {
      expect(unpinned[i - 1].created_at >= unpinned[i].created_at).toBe(true)
    }
  })

  it('非成員讀私密社群 3 的公告 → 403 not_member', async () => {
    expect(await errorOf(api.listAnnouncements(C.accounting))).toEqual({ status: 403, code: 'not_member' })
  })

  it('公開社群非成員可讀公告', async () => {
    const list = await api.listAnnouncements(C.japanese)
    expect(Array.isArray(list)).toBe(true)
  })

  it('一般成員新增公告 → 403 not_admin', async () => {
    // demo 在社群 1 是 member
    expect(await errorOf(api.createAnnouncement(C.python, { title: 'x', body: 'y' }))).toEqual({
      status: 403,
      code: 'not_admin',
    })
  })

  it('owner 新增、編輯、刪除公告', async () => {
    useMockSession(U.jiahao)
    const created = await api.createAnnouncement(C.python, { title: '新公告', body: '內容', is_pinned: true })
    expect(created.author.id).toBe(U.jiahao)
    expect(created.is_pinned).toBe(true)
    const list = await api.listAnnouncements(C.python)
    expect(list[0].id).toBe(created.id)

    const updated = await api.updateAnnouncement(C.python, created.id, { is_pinned: false, title: '改過' })
    expect(updated.title).toBe('改過')
    expect(updated.is_pinned).toBe(false)

    await api.deleteAnnouncement(C.python, created.id)
    const after = await api.listAnnouncements(C.python)
    expect(after.some((a) => a.id === created.id)).toBe(false)
  })

  it('更新不存在的公告 → 404 announcement_not_found', async () => {
    useMockSession(U.jiahao)
    expect(await errorOf(api.updateAnnouncement(C.python, 999999, { title: 'x' }))).toEqual({
      status: 404,
      code: 'announcement_not_found',
    })
  })
})

describe('社群聊天 messages', () => {
  it('非成員讀私密社群聊天 → 403 not_member', async () => {
    expect(await errorOf(api.listCommunityMessages(C.accounting))).toEqual({ status: 403, code: 'not_member' })
  })

  it('成員讀聊天為游標分頁，依 id 遞增', async () => {
    const page = await api.listCommunityMessages(C.python, { limit: 3 })
    expect(page.items.length).toBeLessThanOrEqual(3)
    const ids = page.items.map((m) => m.id)
    expect(ids).toEqual([...ids].sort((a, b) => a - b))
  })

  it('發言後所有成員收到 community.message，並在 2–4 秒後有另一位成員回覆', async () => {
    const jiahaoEvents: string[] = []
    const unsub = subscribe(U.jiahao, (ev) => jiahaoEvents.push(ev.type))
    const before = getDb().community_messages.length

    const sent = await api.sendCommunityMessage(C.python, { body: '  大家好  ' })
    expect(sent.body).toBe('大家好')
    expect(sent.sender.id).toBe(U.demo)

    vi.advanceTimersByTime(10)
    expect(jiahaoEvents).toContain('community.message')

    vi.advanceTimersByTime(5000)
    const newRows = getDb().community_messages.slice(before)
    expect(newRows.length).toBe(2)
    const reply = newRows[1]
    expect(reply.sender_id).not.toBe(U.demo)
    expect(reply.community_id).toBe(C.python)
    unsub()
  })

  it('空白訊息 → 422 validation_error', async () => {
    expect(await errorOf(api.sendCommunityMessage(C.python, { body: '   ' }))).toEqual({
      status: 422,
      code: 'validation_error',
    })
  })
})

describe('目標 goals', () => {
  it('非成員讀私密社群目標 → 403 not_member', async () => {
    expect(await errorOf(api.listGoals(C.accounting))).toEqual({ status: 403, code: 'not_member' })
  })

  it('一般成員建立目標 → 403 not_admin；owner 建立後回傳含項目的 Goal', async () => {
    expect(await errorOf(api.createGoal(C.python, { title: 'x', items: [] }))).toEqual({
      status: 403,
      code: 'not_admin',
    })
    useMockSession(U.jiahao)
    const goal = await api.createGoal(C.python, { title: '新目標', items: ['第一項', '第二項'] })
    expect(goal.items.map((i) => i.title)).toEqual(['第一項', '第二項'])
    expect(goal.created_by.id).toBe(U.jiahao)
    expect(goal.member_count).toBeGreaterThan(0)
    expect(goal.progress).toBe(0)
  })

  it('勾選項目後 my_progress 與 progress 上升，取消後回復；重複勾選不報錯', async () => {
    const goals = await api.listGoals(C.python)
    const goal = goals.find((g) => g.items.some((i) => !i.completed_by_me))
    expect(goal).toBeDefined()
    const item = goal!.items.find((i) => !i.completed_by_me)!
    const base = goal!

    const done = await api.completeGoalItem(C.python, item.id)
    const doneAgain = await api.completeGoalItem(C.python, item.id)
    expect(doneAgain.my_progress).toBe(done.my_progress)
    const doneGoal = done.items.find((i) => i.id === item.id)!
    expect(doneGoal.completed_by_me).toBe(true)
    expect(done.my_progress).toBeGreaterThan(base.my_progress)
    expect(done.progress).toBeGreaterThan(base.progress)

    const undone = await api.uncompleteGoalItem(C.python, item.id)
    expect(undone.my_progress).toBe(base.my_progress)
    expect(undone.progress).toBe(base.progress)
    expect(undone.items.find((i) => i.id === item.id)!.completed_by_me).toBe(false)
  })

  it('不存在的項目 → 404 item_not_found', async () => {
    expect(await errorOf(api.completeGoalItem(C.python, 999999))).toEqual({
      status: 404,
      code: 'item_not_found',
    })
  })

  it('admin 可新增與刪除項目；刪除項目後回傳整個目標', async () => {
    useMockSession(U.jiahao)
    const goals = await api.listGoals(C.python)
    const goalId = goals[0].id
    const withItem = await api.addGoalItem(C.python, goalId, { title: '額外項目' })
    const added = withItem.items.find((i) => i.title === '額外項目')!
    expect(added).toBeDefined()
    const removed = await api.deleteGoalItem(C.python, added.id)
    expect(removed.id).toBe(goalId)
    expect(removed.items.some((i) => i.id === added.id)).toBe(false)
  })

  it('不存在的目標更新 → 404 goal_not_found', async () => {
    useMockSession(U.jiahao)
    expect(await errorOf(api.updateGoal(C.python, 999999, { title: 'x' }))).toEqual({
      status: 404,
      code: 'goal_not_found',
    })
  })
})
