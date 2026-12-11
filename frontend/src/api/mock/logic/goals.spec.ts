import { describe, expect, it } from 'vitest'
import { goalProgress, myProgress } from './goals'

describe('goalProgress（§7.10）', () => {
  it('spec 範例：3 位成員、2 項目、完成 3 次 → 0.5', () => {
    expect(goalProgress([2, 1], 3)).toBe(0.5)
  })

  it('沒有項目時為 0（不會除以零）', () => {
    expect(goalProgress([], 3)).toBe(0)
  })

  it('沒有成員時為 0（不會除以零）', () => {
    expect(goalProgress([1, 2], 0)).toBe(0)
  })

  it('全部成員都完成全部項目 → 1', () => {
    expect(goalProgress([3, 3], 3)).toBe(1)
  })

  it('完全沒有人完成 → 0', () => {
    expect(goalProgress([0, 0, 0], 4)).toBe(0)
  })

  it('四捨五入到小數 3 位：1/3 → 0.333', () => {
    expect(goalProgress([1], 3)).toBe(0.333)
  })

  it('四捨五入到小數 3 位：2/3 → 0.667', () => {
    expect(goalProgress([2], 3)).toBe(0.667)
  })

  it('四捨五入到小數 3 位：7/9 → 0.778', () => {
    expect(goalProgress([7], 9)).toBe(0.778)
  })

  it('結果恰為 0.5 時不產生浮點誤差', () => {
    expect(goalProgress([1, 0, 2, 0], 2)).toBe(0.375)
  })
})

describe('myProgress（§7.10）', () => {
  it('完成 1 / 項目 4 → 0.25', () => {
    expect(myProgress(1, 4)).toBe(0.25)
  })

  it('0 項目時為 0', () => {
    expect(myProgress(0, 0)).toBe(0)
  })

  it('完成全部 → 1', () => {
    expect(myProgress(3, 3)).toBe(1)
  })

  it('未完成任何項目 → 0', () => {
    expect(myProgress(0, 5)).toBe(0)
  })
})
