import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { listPosts } from '@/api/posts'
import ForumView from './ForumView.vue'

vi.mock('@/api/posts', () => ({
  listPosts: vi.fn(),
}))

const emptyPage = { items: [], total: 0, page: 1, page_size: 12 }

let wrapper: VueWrapper | undefined

function makeRouter() {
  const page = { render: () => null }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/forum', name: 'forum', component: ForumView },
      { path: '/forum/new', name: 'post-new', component: page },
      { path: '/forum/:id', name: 'post-detail', component: page },
    ],
  })
}

async function mountForum(url = '/forum') {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  wrapper = mount(RouterView, {
    global: {
      plugins: [router, createPinia()],
    },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router }
}

function findButton(w: VueWrapper, text: string) {
  const button = w.findAll('button').find((b) => b.text() === text)
  if (!button) throw new Error(`button "${text}" not found`)
  return button
}

async function openFilterSheet2(w: VueWrapper) {
  await findButton(w, '篩選2').trigger('click')
  await flushPromises()
}

async function openFilterSheet(w: VueWrapper) {
  await findButton(w, '篩選').trigger('click')
  await flushPromises()
}

/** 篩選面板在搜尋列下方就地展開。 */
function sheetChip(text: string) {
  const el = Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ffp .chip')).find(
    (b) => b.textContent?.trim() === text,
  )
  if (!el) throw new Error(`panel chip "${text}" not found`)
  return el
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(listPosts).mockReset()
  vi.mocked(listPosts).mockResolvedValue(emptyPage)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('ForumView', () => {
  it('loads the first page with the default sort on mount', async () => {
    await mountForum()

    expect(listPosts).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, page_size: 12, sort: 'newest', category: undefined }),
    )
  })

  it('reads filters from the URL and passes them to listPosts', async () => {
    await mountForum('/forum?category=course&subcategory=課程問題&mode=online&q=微積分')

    expect(listPosts).toHaveBeenLastCalledWith(
      expect.objectContaining({
        category: 'course',
        subcategory: '課程問題',
        mode: 'online',
        q: '微積分',
        page: 1,
      }),
    )
  })

  it('writes the chosen category tab to the URL and refetches with it', async () => {
    const { router, wrapper: w } = await mountForum()
    vi.mocked(listPosts).mockClear()

    expect(w.find('.cat-chip').exists()).toBe(false)
    await openFilterSheet(w)
    await findButton(w, '語言交流').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query.category).toBe('language')
    expect(listPosts).toHaveBeenLastCalledWith(
      expect.objectContaining({ category: 'language', page: 1 }),
    )
  })

  it('writes a sheet filter to the URL and refetches with it', async () => {
    const { router, wrapper: w } = await mountForum()
    vi.mocked(listPosts).mockClear()

    await openFilterSheet(w)
    sheetChip('線上').click()
    await flushPromises()

    expect(router.currentRoute.value.query.mode).toBe('online')
    expect(listPosts).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'online' }))
  })

  it('switches sort to popular through the URL', async () => {
    const { router, wrapper: w } = await mountForum()
    vi.mocked(listPosts).mockClear()

    await openFilterSheet(w)
    sheetChip('熱門').click()
    await flushPromises()

    expect(router.currentRoute.value.query.sort).toBe('popular')
    expect(listPosts).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'popular' }))
  })

  it('submits the search box into the q query parameter', async () => {
    const { router, wrapper: w } = await mountForum()
    vi.mocked(listPosts).mockClear()

    await w.find('input[type="search"]').setValue('Python')
    await w.find('form.search').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query.q).toBe('Python')
    expect(listPosts).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'Python' }))
  })

  it('marks the active category chip and shows the filter count', async () => {
    const { wrapper: w } = await mountForum('/forum?category=course&mode=online')
    expect(findButton(w, '篩選2').exists()).toBe(true)
    await openFilterSheet2(w)

    const on = w.findAll('.cat-chip.is-on')
    expect(on).toHaveLength(1)
    expect(on[0].text()).toBe('課程交流')
    expect(on[0].attributes('aria-pressed')).toBe('true')
  })

  it('offers a post FAB that links to the editor with the current category', async () => {
    const { wrapper: w } = await mountForum('/forum?category=language')

    const fab = w.find('a.forum-fab')
    expect(fab.attributes('aria-label')).toBe('發布貼文')
    expect(fab.attributes('href')).toBe('/forum/new?category=language')
  })

  it('shows an error state with retry when loading fails', async () => {
    const { ApiError } = await import('@/api/errors')
    vi.mocked(listPosts).mockRejectedValueOnce(new ApiError(500, 'server', '論壇暫時無法使用'))
    const { wrapper: w } = await mountForum()

    expect(w.text()).toContain('論壇暫時無法使用')
    expect(w.text()).toContain('重新載入')
  })
})
