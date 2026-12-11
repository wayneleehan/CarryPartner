/**
 * 共同目標進度（spec §7.10）。純函式，不碰 db。
 */

/**
 * 社群目標進度：Σ completed_count ÷ (項目數 × member_count)，四捨五入到小數 3 位。
 * 項目數為 0 或成員數為 0 時回傳 0。
 */
export function goalProgress(completedCounts: number[], memberCount: number): number {
  const itemCount = completedCounts.length
  if (itemCount === 0 || memberCount === 0) return 0
  const total = completedCounts.reduce((sum, n) => sum + n, 0)
  return Math.round((total / (itemCount * memberCount)) * 1000) / 1000
}

/**
 * 我的進度：我完成的項目數 ÷ 項目數（0 項目時 0）。不做四捨五入（spec 未規定）。
 */
export function myProgress(myCompleted: number, itemCount: number): number {
  if (itemCount === 0) return 0
  return myCompleted / itemCount
}
