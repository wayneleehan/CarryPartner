import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { mockToken } from '../context'
import { getDb } from '../db'
import { U } from '../ids'
import { useMockSession } from '../testing'
import { postsMock } from './posts'

const TAG_CATEGORY_OK = 'skill' as const

beforeEach(() => useMockSession())

describe('postsMock.listPosts（F38）', () => {
  it('預設依新→舊排序並分頁，total 為全部筆數', async () => {
    const page = await postsMock.listPosts({ page: 1, page_size: 5 })
    expect(page.total).toBe(18)
    expect(page.items).toHaveLength(5)
    expect(page.page).toBe(1)
    expect(page.page_size).toBe(5)
    for (let i = 1; i < page.items.length; i += 1) {
      expect(page.items[i - 1].created_at >= page.items[i].created_at).toBe(true)
    }
  })

  it('category=recruit 回 6 篇', async () => {
    const page = await postsMock.listPosts({ category: 'recruit' })
    expect(page.total).toBe(6)
    expect(page.items.every((p) => p.category === 'recruit')).toBe(true)
  })

  it('mode=online 同時包含 any，mode=offline 同理', async () => {
    const online = await postsMock.listPosts({ mode: 'online', page_size: 50 })
    expect(online.items.every((p) => p.mode === 'online' || p.mode === 'any')).toBe(true)
    const offline = await postsMock.listPosts({ mode: 'offline', page_size: 50 })
    expect(offline.items.every((p) => p.mode === 'offline' || p.mode === 'any')).toBe(true)
    const direct = getDb().posts.filter((p) => p.mode === 'online' || p.mode === 'any')
    expect(online.total).toBe(direct.length)
  })

  it('q 可以比對標題', async () => {
    const page = await postsMock.listPosts({ q: '統計學' })
    expect(page.items.map((p) => p.id)).toContain(11)
  })

  it('tag 以標籤名稱篩選，可併用 tag_category', async () => {
    const pt = getDb().post_tags[0]
    const tag = getDb().tags.find((t) => t.id === pt.tag_id)!
    const byName = await postsMock.listPosts({ tag: tag.name, page_size: 50 })
    expect(byName.items.map((p) => p.id)).toContain(pt.post_id)
    const wrongCategory = await postsMock.listPosts({
      tag: tag.name,
      tag_category: tag.category === 'course' ? 'sport' : 'course',
      page_size: 50,
    })
    expect(wrongCategory.items.map((p) => p.id)).not.toContain(pt.post_id)
  })

  it('author_id 只回該作者的貼文', async () => {
    const page = await postsMock.listPosts({ author_id: U.demo })
    expect(page.items.map((p) => p.id)).toEqual([11])
  })

  it('sort=popular 依 like_count + comment_count 遞減', async () => {
    const page = await postsMock.listPosts({ sort: 'popular', page_size: 50 })
    const score = (p: { like_count: number; comment_count: number }) => p.like_count + p.comment_count
    for (let i = 1; i < page.items.length; i += 1) {
      expect(score(page.items[i - 1]) >= score(page.items[i])).toBe(true)
    }
  })
})

describe('postsMock.getPost（F38）', () => {
  it('回傳含 body 與 saved_by_me 的 PostDetail', async () => {
    const p = await postsMock.getPost(1)
    expect(p.id).toBe(1)
    expect(p.body.length).toBeGreaterThan(0)
    expect(p.saved_by_me).toBe(true)
  })

  it('不存在 → 404 post_not_found', async () => {
    await expect(postsMock.getPost(9999)).rejects.toMatchObject({
      status: 404,
      code: 'post_not_found',
    })
  })
})

describe('postsMock.createPost（F38）', () => {
  it('recruit 貼文：recruit_status 預設 open、保留 headcount、標籤寫入', async () => {
    const p = await postsMock.createPost({
      category: 'recruit',
      subcategory: '尋找專案組員',
      title: '  測試招募  ',
      body: '內容',
      tags: [{ name: 'Python', category: TAG_CATEGORY_OK }],
      mode: 'online',
      time_slots: ['weekend_day'],
      headcount: 3,
    })
    expect(p.title).toBe('測試招募')
    expect(p.author.id).toBe(U.demo)
    expect(p.recruit_status).toBe('open')
    expect(p.headcount).toBe(3)
    expect(p.tags.map((t) => t.name)).toEqual(['Python'])
    expect(getDb().posts.some((row) => row.id === p.id)).toBe(true)
  })

  it('非 recruit 的 subcategory 不屬於該分類 → 422 invalid_subcategory', async () => {
    await expect(
      postsMock.createPost({
        category: 'course',
        subcategory: '攝影交流',
        title: 't',
        body: 'b',
        tags: [],
        mode: 'any',
        time_slots: [],
      }),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_subcategory' })
  })

  it('非 recruit 給 headcount → 422 headcount_not_allowed', async () => {
    await expect(
      postsMock.createPost({
        category: 'course',
        subcategory: '課程問題',
        title: 't',
        body: 'b',
        tags: [],
        mode: 'any',
        time_slots: [],
        headcount: 2,
      }),
    ).rejects.toMatchObject({ status: 422, code: 'headcount_not_allowed' })
  })

  it('標籤類別不在貼文允許範圍 → 422 invalid_tag_category', async () => {
    await expect(
      postsMock.createPost({
        category: 'course',
        subcategory: '課程問題',
        title: 't',
        body: 'b',
        tags: [{ name: '個性', category: 'trait' }],
        mode: 'any',
        time_slots: [],
      }),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_tag_category' })
  })

  it('非 recruit 貼文 recruit_status 與 headcount 為 null', async () => {
    const p = await postsMock.createPost({
      category: 'course',
      subcategory: '課程問題',
      title: 't',
      body: 'b',
      tags: [],
      mode: 'any',
      time_slots: [],
    })
    expect(p.recruit_status).toBeNull()
    expect(p.headcount).toBeNull()
  })
})

describe('postsMock.updatePost（F38）', () => {
  it('demo 可以編輯自己的 P11', async () => {
    const p = await postsMock.updatePost(11, { title: '統計學小考題型（更新）' })
    expect(p.title).toBe('統計學小考題型（更新）')
  })

  it('demo 不能編輯 P1 → 403 not_author', async () => {
    await expect(postsMock.updatePost(1, { title: 'x' })).rejects.toMatchObject({
      status: 403,
      code: 'not_author',
    })
  })

  it('切換成 recruit 設 open 與 headcount；切離 recruit 清空', async () => {
    const toRecruit = await postsMock.updatePost(11, {
      category: 'recruit',
      subcategory: '找讀書夥伴',
      headcount: 2,
    })
    expect(toRecruit.category).toBe('recruit')
    expect(toRecruit.recruit_status).toBe('open')
    expect(toRecruit.headcount).toBe(2)

    const toCourse = await postsMock.updatePost(11, { category: 'course', subcategory: '考試準備' })
    expect(toCourse.recruit_status).toBeNull()
    expect(toCourse.headcount).toBeNull()
  })

  it('tags 有給就整組取代', async () => {
    const p = await postsMock.updatePost(11, { tags: [{ name: '統計', category: 'course' }] })
    expect(p.tags.map((t) => t.name)).toEqual(['統計'])
  })
})

describe('postsMock.updatePostStatus（F38）', () => {
  it('招募貼文作者可以切換狀態', async () => {
    setToken(mockToken(U.pinyu))
    const p = await postsMock.updatePostStatus(2, { recruit_status: 'full' })
    expect(p.recruit_status).toBe('full')
  })

  it('非 recruit 貼文 → 400 not_recruit_post', async () => {
    await expect(postsMock.updatePostStatus(11, { recruit_status: 'closed' })).rejects.toMatchObject({
      status: 400,
      code: 'not_recruit_post',
    })
  })

  it('非作者 → 403 not_author', async () => {
    await expect(postsMock.updatePostStatus(2, { recruit_status: 'closed' })).rejects.toMatchObject({
      status: 403,
      code: 'not_author',
    })
  })
})

describe('postsMock.deletePost（F38）', () => {
  it('非作者 → 403 not_author', async () => {
    await expect(postsMock.deletePost(1)).rejects.toMatchObject({ status: 403, code: 'not_author' })
  })

  it('作者刪除後貼文、留言與收藏一併移除', async () => {
    setToken(mockToken(U.pinyu))
    await postsMock.deletePost(2)
    await expect(postsMock.getPost(2)).rejects.toMatchObject({ status: 404, code: 'post_not_found' })
    const db = getDb()
    expect(db.post_comments.some((c) => c.post_id === 2)).toBe(false)
    expect(db.post_likes.some((l) => l.post_id === 2)).toBe(false)
    expect(db.saved_posts.some((s) => s.post_id === 2)).toBe(false)
  })
})

describe('postsMock 按讚與收藏（冪等）', () => {
  it('按讚兩次只算一次；取消兩次不報錯', async () => {
    await postsMock.unlikePost(1)
    await postsMock.unlikePost(1)
    const base = (await postsMock.getPost(1)).like_count
    const first = await postsMock.likePost(1)
    const second = await postsMock.likePost(1)
    expect(second).toEqual(first)
    expect(first.liked_by_me).toBe(true)
    expect(first.like_count).toBe(base + 1)
    const removed = await postsMock.unlikePost(1)
    expect(removed.liked_by_me).toBe(false)
    expect(removed.like_count).toBe(base)
  })

  it('收藏兩次只留一筆；取消收藏後不在列表', async () => {
    const saved = await postsMock.savePost(4)
    expect(saved.saved).toBe(true)
    await postsMock.savePost(4)
    let list = await postsMock.listSavedPosts()
    expect(list.filter((p) => p.id === 4)).toHaveLength(1)

    const unsaved = await postsMock.unsavePost(4)
    expect(unsaved.saved).toBe(false)
    list = await postsMock.listSavedPosts()
    expect(list.map((p) => p.id)).not.toContain(4)
  })

  it('listSavedPosts 含 demo 收藏的 P1、P4、P7（收藏時間新→舊）', async () => {
    const list = await postsMock.listSavedPosts()
    expect(list.map((p) => p.id).sort((a, b) => a - b)).toEqual([1, 4, 7])
  })
})

describe('postsMock 留言與回覆', () => {
  it('listComments：頂層與回覆都是舊→新，回覆只有一層', async () => {
    const list = await postsMock.listComments(1)
    expect(list.length).toBeGreaterThan(0)
    for (let i = 1; i < list.length; i += 1) {
      expect(list[i - 1].created_at <= list[i].created_at).toBe(true)
    }
    for (const top of list) {
      expect(top.parent_id).toBeNull()
      for (let i = 0; i < top.replies.length; i += 1) {
        expect(top.replies[i].parent_id).toBe(top.id)
        expect(top.replies[i].replies).toEqual([])
        if (i > 0) expect(top.replies[i - 1].created_at <= top.replies[i].created_at).toBe(true)
      }
    }
  })

  it('回覆的回覆歸到頂層留言之下', async () => {
    const top = (await postsMock.listComments(1))[0]
    const reply = await postsMock.addComment(1, { body: '第一則回覆', parent_id: top.id })
    expect(reply.parent_id).toBe(top.id)
    const nested = await postsMock.addComment(1, { body: '回覆的回覆', parent_id: reply.id })
    expect(nested.parent_id).toBe(top.id)

    const refreshed = (await postsMock.listComments(1)).find((c) => c.id === top.id)!
    const ids = refreshed.replies.map((r) => r.id)
    expect(ids).toContain(reply.id)
    expect(ids).toContain(nested.id)
    expect(refreshed.replies.every((r) => r.replies.length === 0)).toBe(true)
  })

  it('留言內容空白或超過 1000 字 → 422 validation_error', async () => {
    await expect(postsMock.addComment(1, { body: '   ' })).rejects.toMatchObject({
      status: 422,
      code: 'validation_error',
    })
    await expect(postsMock.addComment(1, { body: 'a'.repeat(1001) })).rejects.toMatchObject({
      status: 422,
      code: 'validation_error',
    })
  })

  it('deleteComment：非留言作者也非貼文作者 → 403；貼文作者可刪，連同回覆一起刪除', async () => {
    const comment = await postsMock.addComment(1, { body: 'demo 的留言' })
    await postsMock.addComment(1, { body: '回覆', parent_id: comment.id })

    setToken(mockToken(U.guanting))
    await expect(postsMock.deleteComment(comment.id)).rejects.toMatchObject({
      status: 403,
      code: 'not_author',
    })

    setToken(mockToken(U.yuki))
    await postsMock.deleteComment(comment.id)
    const db = getDb()
    expect(db.post_comments.some((c) => c.id === comment.id)).toBe(false)
    expect(db.post_comments.some((c) => c.parent_id === comment.id)).toBe(false)
  })
})
