import { describe, expect, it } from 'vitest'
import type { Goal } from '@/api/types'
import { applyCompletion, computeProgress } from './goalMath'

function makeGoal(): Goal {
  return {
    id: 1,
    community_id: 1,
    title: '期中考前完成 Ch1–Ch6',
    description: '',
    due_date: null,
    created_by: {
      id: 1,
      username: 'a',
      nickname: 'A',
      avatar_url: null,
      school: '',
      department: '',
      grade: '',
    },
    created_at: '2026-12-01T10:00:00',
    items: [
      { id: 10, title: 'Ch1', position: 0, completed_count: 1, completed_by_me: false },
      { id: 11, title: 'Ch2', position: 1, completed_count: 0, completed_by_me: false },
    ],
    member_count: 3,
    progress: 1 / 6,
    my_progress: 0,
  }
}

describe('goalMath', () => {
  it('computeProgress 依 spec §7.10 計算並四捨五入到 3 位', () => {
    const goal = makeGoal()
    expect(computeProgress(goal.items, goal.member_count)).toEqual({
      progress: 0.167,
      my_progress: 0,
    })
  })

  it('0 項目或 0 成員時為 0', () => {
    expect(computeProgress([], 3)).toEqual({ progress: 0, my_progress: 0 })
    expect(computeProgress(makeGoal().items, 0)).toEqual({ progress: 0, my_progress: 0 })
  })

  it('applyCompletion 完成項目會更新人數與我的進度', () => {
    const next = applyCompletion(makeGoal(), 10, true)
    expect(next.items[0]).toMatchObject({ completed_count: 2, completed_by_me: true })
    expect(next.my_progress).toBe(0.5)
    expect(next.progress).toBe(0.333)
  })

  it('applyCompletion 取消完成可回滾，且不會變成負數', () => {
    const done = applyCompletion(makeGoal(), 10, true)
    const rolled = applyCompletion(done, 10, false)
    expect(rolled.items[0]).toMatchObject({ completed_count: 1, completed_by_me: false })
    expect(rolled.my_progress).toBe(0)

    // 尚未完成的項目再取消，人數不得變成負數
    const zero = applyCompletion(makeGoal(), 11, false)
    expect(zero.items[1].completed_count).toBe(0)
  })

  it('狀態已相同或找不到項目時回傳原物件（冪等）', () => {
    const goal = makeGoal()
    expect(applyCompletion(goal, 10, false)).toBe(goal)
    expect(applyCompletion(goal, 999, true)).toBe(goal)
  })
})
