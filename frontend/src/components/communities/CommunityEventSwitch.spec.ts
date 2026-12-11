import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import CommunityEventSwitch from './CommunityEventSwitch.vue'

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/communities', component: { template: '<div />' } },
      { path: '/events', component: { template: '<div />' } },
    ],
  })
}

describe('CommunityEventSwitch', () => {
  it('links to both routes and marks the active segment', async () => {
    const router = makeRouter()
    await router.push('/events')
    const w = mount(CommunityEventSwitch, { props: { active: 'events' }, global: { plugins: [router] } })
    const links = w.findAll('a')
    expect(links.map((a) => a.text())).toEqual(['社群', '活動'])
    expect(links[0].attributes('href')).toBe('/communities')
    expect(links[1].attributes('href')).toBe('/events')
    expect(links[1].attributes('aria-current')).toBe('page')
    expect(links[1].classes()).toContain('is-on')
    expect(links[0].classes()).not.toContain('is-on')
  })
})
