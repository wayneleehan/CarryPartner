// 目標進度的純函式（spec §7.10 Goal 計算）。前端只用於樂觀更新；伺服器回傳後以伺服器資料為準。
import type { Goal, GoalItem } from '@/api/types'

const round3 = (n: number): number => Math.round(n * 1000) / 1000

/**
 * progress ＝ Σ completed_count ÷ (項目數 × member_count)；項目數或成員數為 0 時為 0。
 * my_progress ＝ 我完成的項目數 ÷ 項目數；0 項目時為 0（不四捨五入，與 mock logic/goals.ts 一致）。
 */
export function computeProgress(
  items: GoalItem[],
  memberCount: number,
): Pick<Goal, 'progress' | 'my_progress'> {
  const total = items.length * memberCount
  const done = items.reduce((sum, item) => sum + item.completed_count, 0)
  const mine = items.filter((item) => item.completed_by_me).length
  return {
    progress: total > 0 ? round3(done / total) : 0,
    my_progress: items.length > 0 ? mine / items.length : 0,
  }
}

/**
 * 樂觀地把某個項目設為 done（true＝完成、false＝取消）。
 * 冪等：項目狀態已是 done 時回傳原物件；也可用來回滾（傳入相反值）。
 */
export function applyCompletion(goal: Goal, itemId: number, done: boolean): Goal {
  const target = goal.items.find((item) => item.id === itemId)
  if (!target || target.completed_by_me === done) return goal
  const delta = done ? 1 : -1
  const items = goal.items.map((item) =>
    item.id === itemId
      ? {
          ...item,
          completed_by_me: done,
          completed_count: Math.max(0, item.completed_count + delta),
        }
      : item,
  )
  return { ...goal, items, ...computeProgress(items, goal.member_count) }
}
