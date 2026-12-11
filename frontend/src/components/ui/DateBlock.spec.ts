import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import DateBlock from './DateBlock.vue'

describe('DateBlock', () => {
  it('shows the uppercase English month and the day without timezone shift', () => {
    const w = mount(DateBlock, { props: { date: '2026-12-10T19:00:00' } })
    expect(w.find('.db-month').text()).toBe('DEC')
    expect(w.find('.db-day').text()).toBe('10')
  })

  it('handles the first day of a month and single-digit days', () => {
    const w = mount(DateBlock, { props: { date: '2027-01-05T09:30:00' } })
    expect(w.find('.db-month').text()).toBe('JAN')
    expect(w.find('.db-day').text()).toBe('5')
  })

  it('applies size classes (sm 48px, md 64px via CSS)', () => {
    expect(mount(DateBlock, { props: { date: '2026-06-01T00:00:00', size: 'sm' } }).classes()).toContain('size-sm')
    expect(mount(DateBlock, { props: { date: '2026-06-01T00:00:00' } }).classes()).toContain('size-md')
  })
})
