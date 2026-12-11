import { describe, expect, it } from 'vitest'
import type { MatchInfo, TagCategory } from '@/api/types'
import {
  FALLBACK_MATCH,
  makeFallbackMatch,
  compareRecommendations,
  scorePair,
  type MatchProfile,
} from './matching'

type Side = Partial<Record<TagCategory, Record<number, string>>>

function profile(p: Partial<MatchProfile> & { have?: Side; want?: Side } = {}): MatchProfile {
  return {
    user_id: p.user_id ?? 1,
    have: p.have ?? {},
    want: p.want ?? {},
    modes: p.modes ?? [],
    slots: p.slots ?? [],
  }
}

describe('scorePair（§10.2 計分）', () => {
  it('PDF 範例：我想學 Python，對方擅長 Python → 單一 B1 理由字串逐字相符', () => {
    const me = profile({ want: { skill: { 1: 'Python' } } })
    const other = profile({ user_id: 2, have: { skill: { 1: 'Python' } } })
    const m = scorePair(me, other)
    expect(m.reasons).toEqual(['你想學「Python」，而對方擅長「Python」'])
    expect(m.score).toBe(3)
    expect(m.two_way).toBe(false)
  })

  it('空 profile：分數 0、reasons 為空、非雙向', () => {
    expect(scorePair(profile(), profile({ user_id: 2 }))).toEqual({
      score: 0,
      two_way: false,
      reasons: [],
    })
  })

  it('trait 不計分也不出現在理由中', () => {
    const me = profile({ have: { trait: { 30: '擅長報告' } }, want: { trait: { 31: '很會統整筆記' } } })
    const other = profile({
      user_id: 2,
      have: { trait: { 31: '很會統整筆記' } },
      want: { trait: { 30: '擅長報告' } },
    })
    expect(scorePair(me, other)).toEqual({ score: 0, two_way: false, reasons: [] })
  })
})

describe('雙向互補（§10.2、§10.3 第 1 條）', () => {
  // me 想學 Python（B1）、我修過經濟學（對方想了解→A2）
  const me = profile({
    have: { course: { 10: '經濟學原理' } },
    want: { skill: { 1: 'Python' } },
  })
  const other = profile({
    user_id: 2,
    have: { skill: { 1: 'Python' } },
    want: { course: { 10: '經濟學原理' } },
  })

  it('同時有 (A1∪B1) 與 (A2∪B2) 時 two_way 為真、加 5 分，理由只出現雙向互補一條', () => {
    const m = scorePair(me, other)
    expect(m.two_way).toBe(true)
    // B1 3 + A2 2 + 雙向 5
    expect(m.score).toBe(10)
    expect(m.reasons).toEqual(['雙向互補：你能教對方「經濟學原理」，對方能教你「Python」'])
  })

  it('只有單向時 two_way 為假、不加 5 分', () => {
    const m = scorePair(me, profile({ user_id: 2, have: { skill: { 1: 'Python' } } }))
    expect(m.two_way).toBe(false)
    expect(m.score).toBe(3)
  })
})

describe('各理由模板（§10.3）', () => {
  it('第 2 條 A1：你想了解{x}，對方已修過（不加雙向）', () => {
    const me = profile({ want: { course: { 10: '經濟學原理' } } })
    const other = profile({ user_id: 2, have: { course: { 10: '經濟學原理' } } })
    expect(scorePair(me, other)).toEqual({
      score: 3,
      two_way: false,
      reasons: ['你想了解「經濟學原理」，對方已修過'],
    })
  })

  it('第 3 條 B1 多項：你想學{x}，而對方都擅長', () => {
    const me = profile({ want: { skill: { 1: 'Python', 2: '剪輯' } } })
    const other = profile({ user_id: 2, have: { skill: { 1: 'Python', 2: '剪輯' } } })
    const m = scorePair(me, other)
    expect(m.reasons).toEqual(['你想學「Python」、「剪輯」，而對方都擅長'])
    expect(m.score).toBe(6)
  })

  it('第 4 條 A2：對方想了解你修過的{x}', () => {
    const me = profile({ have: { course: { 10: '經濟學原理' } } })
    const other = profile({ user_id: 2, want: { course: { 10: '經濟學原理' } } })
    expect(scorePair(me, other)).toEqual({
      score: 2,
      two_way: false,
      reasons: ['對方想了解你修過的「經濟學原理」'],
    })
  })

  it('第 5 條 B2：對方想學{x}，正好是你擅長的', () => {
    const me = profile({ have: { skill: { 1: 'Python' } } })
    const other = profile({ user_id: 2, want: { skill: { 1: 'Python' } } })
    expect(scorePair(me, other)).toEqual({
      score: 2,
      two_way: false,
      reasons: ['對方想學「Python」，正好是你擅長的'],
    })
  })

  it('第 6 條 C1：你們都喜歡{x}（共同興趣 1.5 分）', () => {
    const me = profile({ have: { interest: { 5: '攝影' } } })
    const other = profile({ user_id: 2, have: { interest: { 5: '攝影' } } })
    expect(scorePair(me, other)).toEqual({ score: 1.5, two_way: false, reasons: ['你們都喜歡「攝影」'] })
  })

  it('第 7 條 C2：你們都想學{x}，可以一起練習', () => {
    const me = profile({ want: { skill: { 1: 'Python' } } })
    const other = profile({ user_id: 2, want: { skill: { 1: 'Python' } } })
    expect(scorePair(me, other)).toEqual({
      score: 1,
      two_way: false,
      reasons: ['你們都想學「Python」，可以一起練習'],
    })
  })

  it('第 8 條 D1：你們都在找{x}（need 只在 want）', () => {
    const me = profile({ want: { need: { 20: '語言交換' } } })
    const other = profile({ user_id: 2, want: { need: { 20: '語言交換' } } })
    expect(scorePair(me, other)).toEqual({
      score: 1,
      two_way: false,
      reasons: ['你們都在找「語言交換」'],
    })
  })

  it('第 9 條 D2：可配合時段相符：{slot}（第一個共同時段，依固定順序）', () => {
    const me = profile({ slots: ['weekend_day', 'weekday_night'] })
    const other = profile({ user_id: 2, slots: ['weekday_night', 'weekend_day'] })
    expect(scorePair(me, other)).toEqual({
      score: 1,
      two_way: false,
      reasons: ['可配合時段相符：平日晚上'],
    })
  })

  it('D2 只因 flexible 成立時寫「時間彈性」', () => {
    const me = profile({ slots: ['flexible'] })
    const other = profile({ user_id: 2, slots: ['weekday_night'] })
    expect(scorePair(me, other)).toEqual({
      score: 1,
      two_way: false,
      reasons: ['可配合時段相符：時間彈性'],
    })
  })

  it('第 10 條（併入第 9 條）：D3 線上相符 → ・都可線上，加 0.5 分', () => {
    const me = profile({ slots: ['weekday_night'], modes: ['online'] })
    const other = profile({ user_id: 2, slots: ['weekday_night'], modes: ['online', 'group'] })
    expect(scorePair(me, other)).toEqual({
      score: 1.5,
      two_way: false,
      reasons: ['可配合時段相符：平日晚上・都可線上'],
    })
  })

  it('第 10 條：D3 實體相符 → ・都可實體', () => {
    const me = profile({ slots: ['weekday_night'], modes: ['offline'] })
    const other = profile({ user_id: 2, slots: ['weekday_night'], modes: ['offline'] })
    expect(scorePair(me, other).reasons).toEqual(['可配合時段相符：平日晚上・都可實體'])
  })

  it('D3 單獨成立（時段不相符）不產生理由、仍加 0.5 分', () => {
    const me = profile({ slots: ['weekday_day'], modes: ['online'] })
    const other = profile({ user_id: 2, slots: ['weekend_night'], modes: ['online'] })
    expect(scorePair(me, other)).toEqual({ score: 0.5, two_way: false, reasons: [] })
  })

  it('D2 需雙方都有設定時段', () => {
    const me = profile({ slots: ['flexible'] })
    const other = profile({ user_id: 2, slots: [] })
    expect(scorePair(me, other)).toEqual({ score: 0, two_way: false, reasons: [] })
  })

  it('D2 時段不相符（無共同且無 flexible）→ 不加分', () => {
    const me = profile({ slots: ['weekday_day'] })
    const other = profile({ user_id: 2, slots: ['weekend_night'] })
    expect(scorePair(me, other).score).toBe(0)
  })

  it('理由最多 3 條，依 §10.3 順序取前 3', () => {
    // A1、B1、C1、C2、D1 同時成立（非雙向）→ 只取 A1、B1、C1
    const me = profile({
      want: { course: { 10: '經濟學原理' }, skill: { 1: 'Python' }, need: { 20: '語言交換' } },
      have: { interest: { 5: '攝影' } },
    })
    const other = profile({
      user_id: 2,
      have: { course: { 10: '經濟學原理' }, skill: { 1: 'Python' }, interest: { 5: '攝影' } },
      want: { need: { 20: '語言交換' } },
    })
    const m = scorePair(me, other)
    expect(m.two_way).toBe(false)
    expect(m.reasons).toEqual([
      '你想了解「經濟學原理」，對方已修過',
      '你想學「Python」，而對方擅長「Python」',
      '你們都喜歡「攝影」',
    ])
  })
})

describe('上限與排序（§10.2 取前 N 依 tag_id 遞增）', () => {
  it('A1 上限 3 項：第 4 項不加分、名稱只取前 2 個（依 tag_id 遞增）', () => {
    const me = profile({
      want: { course: { 4: '課程D', 2: '課程B', 1: '課程A', 3: '課程C' } },
    })
    const other = profile({
      user_id: 2,
      have: { course: { 1: '課程A', 2: '課程B', 3: '課程C', 4: '課程D' } },
    })
    const m = scorePair(me, other)
    expect(m.score).toBe(9)
    expect(m.reasons).toEqual(['你想了解「課程A」、「課程B」，對方已修過'])
  })

  it('C1 共同興趣上限 4 項：第 5 項不加分（4 × 1.5 = 6）', () => {
    const interests = { 1: 'a', 2: 'b', 3: 'c', 4: 'd', 5: 'e' }
    const m = scorePair(
      profile({ have: { interest: interests } }),
      profile({ user_id: 2, have: { interest: interests } }),
    )
    expect(m.score).toBe(6)
  })

  it('B1 上限 3 項：超過的技能不加分', () => {
    const skills = { 1: 'A', 2: 'B', 3: 'C', 4: 'D' }
    const m = scorePair(
      profile({ want: { skill: skills } }),
      profile({ user_id: 2, have: { skill: skills } }),
    )
    expect(m.score).toBe(9)
  })

  it('C2 跨 LEARNABLE 與 course 類別，但 trait 不算', () => {
    const me = profile({ want: { course: { 1: '課程A' }, sport: { 2: '羽球' }, trait: { 3: '擅長報告' } } })
    const other = profile({ user_id: 2, want: { course: { 1: '課程A' }, sport: { 2: '羽球' }, trait: { 3: '擅長報告' } } })
    expect(scorePair(me, other).score).toBe(2)
  })

  it('分數加總：C1 1.5 + D2 1 + D3 0.5 = 3', () => {
    const me = profile({ have: { interest: { 5: '攝影' } }, slots: ['flexible'], modes: ['online'] })
    const other = profile({
      user_id: 2,
      have: { interest: { 5: '攝影' } },
      slots: ['weekday_night'],
      modes: ['online'],
    })
    expect(scorePair(me, other).score).toBe(3)
  })
})

describe('compareRecommendations（§10.4 排序）', () => {
  const m = (score: number, two_way = false): MatchInfo => ({ score, two_way, reasons: [] })

  it('two_way 優先於分數', () => {
    const list = [
      { user_id: 1, match: m(9, false) },
      { user_id: 2, match: m(5, true) },
    ]
    list.sort(compareRecommendations)
    expect(list.map((x) => x.user_id)).toEqual([2, 1])
  })

  it('同為 two_way 或同為非 two_way 時 score 遞減', () => {
    const list = [
      { user_id: 1, match: m(3) },
      { user_id: 2, match: m(6) },
      { user_id: 3, match: m(4.5, true) },
      { user_id: 4, match: m(8, true) },
    ]
    list.sort(compareRecommendations)
    expect(list.map((x) => x.user_id)).toEqual([4, 3, 2, 1])
  })

  it('分數相同時 user_id 遞減（較新的人優先）', () => {
    const list = [
      { user_id: 3, match: m(2) },
      { user_id: 7, match: m(2) },
      { user_id: 5, match: m(2) },
    ]
    list.sort(compareRecommendations)
    expect(list.map((x) => x.user_id)).toEqual([7, 5, 3])
  })

  it('相同鍵時回傳 0', () => {
    expect(compareRecommendations({ user_id: 1, match: m(2) }, { user_id: 1, match: m(2) })).toBe(0)
  })
})

describe('FALLBACK_MATCH（§10.4 補位）', () => {
  it('makeFallbackMatch 回傳分數 0、非雙向、固定理由', () => {
    expect(makeFallbackMatch()).toEqual({
      score: 0,
      two_way: false,
      reasons: ['新加入的同學，打聲招呼吧'],
    })
  })

  it('每次呼叫回傳新物件，改動不影響之後的補位', () => {
    const a = makeFallbackMatch()
    a.reasons.push('污染')
    a.score = 9
    expect(makeFallbackMatch()).toEqual({
      score: 0,
      two_way: false,
      reasons: ['新加入的同學，打聲招呼吧'],
    })
  })

  it('FALLBACK_MATCH 深層凍結，且內容與工廠一致', () => {
    expect(Object.isFrozen(FALLBACK_MATCH)).toBe(true)
    expect(Object.isFrozen(FALLBACK_MATCH.reasons)).toBe(true)
    expect(FALLBACK_MATCH).toEqual(makeFallbackMatch())
    expect(() => {
      ;(FALLBACK_MATCH.reasons as string[]).push('x')
    }).toThrow()
  })
})
