import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { BadgeSummary, BadgeType } from '@/api/types'
import { BADGE_META } from '@/constants'
import BadgeList from './BadgeList.vue'

vi.mock('@/api/users', () => ({ giveBadge: vi.fn(), withdrawBadge: vi.fn() }))

const TYPES = Object.keys(BADGE_META) as BadgeType[]

function makeBadges(n: number): BadgeSummary[] {
  return TYPES.slice(0, n).map((type, i) => ({
    badge_type: type,
    label: BADGE_META[type].label,
    count: i + 1,
    given_by_me: false,
  }))
}

function mountList(n: number, canGive = false) {
  return mount(BadgeList, {
    props: { badges: makeBadges(n), canGive, userId: 2 },
    attachTo: document.body,
  })
}

describe('BadgeList', () => {
  beforeEach(() => setActivePinia(createPinia()))
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('一列最多 5 顆，沒有超出時不顯示「查看全部」', () => {
    const w = mountList(5)
    expect(w.findAll('.badges__item')).toHaveLength(5)
    expect(w.text()).not.toContain('查看全部')
    // emoji 為 SVG
    expect(w.find('.badges__item svg').exists()).toBe(true)
  })

  it('超過 5 顆時只列前 5 顆，「查看全部」開啟 sheet 並列出全部', async () => {
    const w = mountList(8)
    expect(w.findAll('.badges__item')).toHaveLength(5)

    const more = w.findAll('button').find((b) => b.text().includes('查看全部'))
    expect(more).toBeTruthy()
    expect(more!.text()).toContain('8')
    await more!.trigger('click')
    await flushPromises()

    expect(document.body.querySelectorAll('.badges__all-row')).toHaveLength(8)
  })

  it('沒有 badge 時顯示空狀態文字', () => {
    const w = mountList(0)
    expect(w.text()).toContain('尚未收到 badge')
  })

  it('可送 badge 時顯示「送 badge」並列出 10 種選項', () => {
    const w = mountList(1, true)
    expect(w.text()).toContain('送 badge')
    expect(w.findAll('.badges__option')).toHaveLength(TYPES.length)
  })
})
