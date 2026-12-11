import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { UserCard } from '@/api/types'
import MatchCard from './MatchCard.vue'

const tag = (id: number, name: string, category: 'course' | 'skill' = 'skill') => ({ id, name, category })

function card(over: Partial<UserCard> = {}): UserCard {
  return {
    id: 5,
    username: 'a',
    nickname: '小安',
    avatar_url: null,
    school: '測試大學',
    department: '資管系',
    grade: '大二',
    have_tags: [tag(1, 'A'), tag(2, 'B'), tag(3, 'C'), tag(4, 'D')],
    want_tags: [tag(5, 'E'), tag(6, 'F'), tag(7, 'G')],
    trait_tags: [],
    need_tags: [],
    collab_modes: [],
    time_slots: [],
    match: { score: 80, two_way: true, reasons: ['原因一', '原因二', '原因三', '原因四'] },
    is_saved: false,
    connection_status: 'none',
    ...over,
  }
}

describe('MatchCard', () => {
  it('shows name, meta, max 3 reasons, 3 have + 2 want tags and a +N chip', () => {
    const w = mount(MatchCard, { props: { card: card(), position: 2, total: 9 } })
    expect(w.find('.match-card__name').text()).toBe('小安')
    expect(w.find('.match-card__meta').text()).toBe('測試大學・資管系・大二')
    expect(w.findAll('.match-card__reasons li')).toHaveLength(3)
    expect(w.find('.match-card__more').text()).toBe('+2')
    expect(w.find('.match-card__flag').text()).toBe('雙向互補')
    expect(w.attributes('aria-label')).toBe('小安，第 2 位，共 9 位')
    expect(w.attributes('aria-roledescription')).toBe('推薦卡片')
  })

  it('falls back to a placeholder when there is no photo, and hides the two-way flag', () => {
    const w = mount(MatchCard, {
      props: { card: card({ match: null, have_tags: [], want_tags: [] }), position: 1, total: 1 },
    })
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('[role="img"]').exists()).toBe(true)
    expect(w.find('.match-card__flag').exists()).toBe(false)
  })

  it('the next card is aria-hidden, and setProgress writes stamp opacity directly', () => {
    const w = mount(MatchCard, { props: { card: card(), position: 2, total: 3, isNext: true } })
    expect(w.attributes('aria-hidden')).toBe('true')
    const vm = w.vm as unknown as { setProgress: (p: number) => void }
    vm.setProgress(0.5)
    expect((w.find('.match-card__stamp--invite').element as HTMLElement).style.opacity).toBe('0.5')
    expect((w.find('.match-card__stamp--skip').element as HTMLElement).style.opacity).toBe('0')
    vm.setProgress(-1)
    expect((w.find('.match-card__stamp--skip').element as HTMLElement).style.opacity).toBe('1')
  })
})
