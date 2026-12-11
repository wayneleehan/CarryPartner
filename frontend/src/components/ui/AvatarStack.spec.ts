import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AvatarStack from './AvatarStack.vue'

const users = Array.from({ length: 5 }, (_, i) => ({
  id: i + 1,
  nickname: `同學${i + 1}`,
  avatar_url: null,
}))

describe('AvatarStack', () => {
  it('shows +N when total exceeds max', () => {
    const w = mount(AvatarStack, { props: { users, total: 12, max: 5 } })
    expect(w.findAll('.avatar')).toHaveLength(5)
    expect(w.find('.stack-more').text()).toBe('+7')
  })

  it('shows no overflow badge when total is within max', () => {
    const w = mount(AvatarStack, { props: { users: users.slice(0, 3), total: 3 } })
    expect(w.findAll('.avatar')).toHaveLength(3)
    expect(w.find('.stack-more').exists()).toBe(false)
  })

  it('shows +N whenever total exceeds the avatars actually shown', () => {
    const w = mount(AvatarStack, { props: { users: users.slice(0, 3), total: 6, max: 5 } })
    expect(w.findAll('.avatar')).toHaveLength(3)
    expect(w.find('.stack-more').text()).toBe('+3')
  })

  it('defaults max to 5', () => {
    const w = mount(AvatarStack, { props: { users, total: 6 } })
    expect(w.find('.stack-more').text()).toBe('+1')
  })
})
