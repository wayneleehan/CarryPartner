import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { PostSummary } from '@/api/types'
import PostTile from './PostTile.vue'

function makePost(patch: Partial<PostSummary> = {}): PostSummary {
  return {
    id: 7,
    author: { id: 2, nickname: '小安', avatar_url: null, school: '台大', department: '資管', grade: '大三' },
    category: 'course',
    subcategory: '課程問題',
    title: '微積分期中怎麼準備',
    excerpt: '想找人一起刷題，每週一次。',
    need_type: null,
    mode: 'online',
    time_slots: [],
    headcount: null,
    recruit_status: null,
    image_url: null,
    tags: [],
    like_count: 3,
    comment_count: 2,
    liked_by_me: false,
    saved_by_me: false,
    created_at: '2026-01-01T10:00:00',
    ...patch,
  } as PostSummary
}

function mountTile(post: PostSummary) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }] })
  return mount(PostTile, { props: { post }, global: { plugins: [router] } })
}

describe('PostTile', () => {
  it('links to the post and shows title, category and counts', () => {
    const w = mountTile(makePost())
    expect(w.attributes('href')).toBe('/forum/7')
    expect(w.text()).toContain('微積分期中怎麼準備')
    expect(w.text()).toContain('課程交流')
    const stats = w.findAll('.pt-stat').map((s) => s.text())
    expect(stats).toEqual(['3個讚', '2則留言'])
    expect(w.classes()).toContain('is-course')
  })

  it('renders no thumbnail without an image and a 72px one with an image', () => {
    expect(mountTile(makePost()).find('img.pt-img').exists()).toBe(false)
    const w = mountTile(makePost({ image_url: '/demo/x.jpg' }))
    const img = w.find('img.pt-img')
    expect(img.exists()).toBe(true)
    expect(img.attributes('width')).toBe('72')
    expect(img.attributes('loading')).toBe('lazy')
  })

  it('shows the recruit status only for recruit posts', () => {
    const w = mountTile(makePost({ category: 'recruit', recruit_status: 'open' }))
    expect(w.find('.pt-status').text()).toBe('徵求中')
    expect(mountTile(makePost()).find('.pt-status').exists()).toBe(false)
  })
})
