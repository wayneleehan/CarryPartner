// 論壇 handlers（spec §7.8、§5.8、§4.5）：貼文 CRUD、篩選排序、按讚／收藏（冪等）、留言與一層回覆。
import type { PostsApi } from '@/api/contracts'
import type {
  Comment,
  CommentCreateIn,
  LikeOut,
  PostCategory,
  PostCreateIn,
  PostMode,
  PostQuery,
  PostStatusIn,
  PostSummary,
  PostUpdateIn,
  RecruitStatus,
  SaveOut,
  TagCategory,
  TagInput,
} from '@/api/types'
import { POST_SUBCATEGORIES } from '@/constants'
import { nowStr } from '../clock'
import { ensureTag, getDb, nextId } from '../db'
import { requireMe } from '../context'
import { fail, paginate, read, write } from '../respond'
import { type MockDb, type PostCommentRow, type PostRow, type TagRow } from '../schema'
import { userSummary } from '../serializers/base'
import { comments, postDetail, postSummary } from '../serializers/content'

const POST_MODES: PostMode[] = ['online', 'offline', 'any']
const RECRUIT_STATUSES: RecruitStatus[] = ['open', 'full', 'closed']
const POST_TAG_CATEGORIES: TagCategory[] = ['course', 'skill', 'sport', 'language', 'interest']
const MAX_POST_TAGS = 10
const MAX_TITLE = 100
const MAX_BODY = 5000
const MAX_COMMENT = 1000
const MAX_HEADCOUNT = 50

// ---------- 私有工具 ----------

/** 刪除所有符合條件的列（原地修改，保留陣列參照）。 */
function removeWhere<T>(list: T[], pred: (item: T) => boolean): void {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (pred(list[i])) list.splice(i, 1)
  }
}

function findPost(db: MockDb, id: number): PostRow {
  return db.posts.find((p) => p.id === id) ?? fail(404, 'post_not_found', '找不到此貼文')
}

/** 去除前後空白後檢查非空與字數上限；失敗 → 422 validation_error。 */
function requireText(value: string, max: number): string {
  const trimmed = value.trim()
  if (trimmed.length === 0 || Array.from(trimmed).length > max) {
    fail(422, 'validation_error', '輸入資料格式錯誤')
  }
  return trimmed
}

function checkMode(mode: PostMode): void {
  if (!POST_MODES.includes(mode)) fail(422, 'validation_error', '輸入資料格式錯誤')
}

function checkSubcategory(category: PostCategory, subcategory: string): void {
  if (!(category in POST_SUBCATEGORIES)) fail(422, 'validation_error', '輸入資料格式錯誤')
  if (!POST_SUBCATEGORIES[category].includes(subcategory)) {
    fail(422, 'invalid_subcategory', '子分類不屬於此分類')
  }
}

/** 招募人數只有 recruit 可填（1–50）；其他類別一律回傳 null。 */
function checkHeadcount(category: PostCategory, headcount: number | null): number | null {
  if (category !== 'recruit') {
    if (headcount !== null) fail(422, 'headcount_not_allowed', '只有招募貼文可以設定招募人數')
    return null
  }
  if (headcount === null) return null
  if (!Number.isInteger(headcount) || headcount < 1 || headcount > MAX_HEADCOUNT) {
    fail(422, 'validation_error', '輸入資料格式錯誤')
  }
  return headcount
}

/**
 * 驗證並解析貼文標籤（不寫入 db 的貼文關聯；標籤不存在會建立）。
 * 順序：名稱長度 → 類別 → 去重 → 上限 10 個。驗證全部通過後才 ensureTag。
 */
function resolvePostTags(db: MockDb, inputs: TagInput[]): TagRow[] {
  const unique = new Map<string, TagInput & { name: string }>()
  for (const input of inputs) {
    const name = input.name.trim()
    if (name.length === 0 || Array.from(name).length > 40) {
      fail(422, 'invalid_tag_name', '標籤名稱長度需為 1–40 字')
    }
    if (!POST_TAG_CATEGORIES.includes(input.category)) {
      fail(422, 'invalid_tag_category', '標籤類別不合法')
    }
    unique.set(`${input.category}:${name.toLowerCase()}`, { name, category: input.category })
  }
  if (unique.size > MAX_POST_TAGS) fail(422, 'too_many_tags', '標籤數量上限為 10 個')
  return [...unique.values()].map((t) => ensureTag(db, t.category, t.name))
}

/** 整組取代貼文標籤（post_tags 的 PK 是 post_id＋tag_id，所以去重）。 */
function replacePostTags(db: MockDb, postId: number, tags: TagRow[]): void {
  removeWhere(db.post_tags, (pt) => pt.post_id === postId)
  for (const tag of tags) {
    if (!db.post_tags.some((pt) => pt.post_id === postId && pt.tag_id === tag.id)) {
      db.post_tags.push({ post_id: postId, tag_id: tag.id })
    }
  }
}

function tagNameOf(db: MockDb, tagId: number): string {
  return db.tags.find((t) => t.id === tagId)?.name ?? ''
}

function likeOut(db: MockDb, postId: number, meId: number): LikeOut {
  return {
    like_count: db.post_likes.filter((l) => l.post_id === postId).length,
    liked_by_me: db.post_likes.some((l) => l.post_id === postId && l.user_id === meId),
  }
}

/** 文字關鍵字：標題、內文、標籤名稱包含（不分大小寫）。 */
function matchesKeyword(db: MockDb, row: PostRow, keyword: string): boolean {
  if (row.title.toLowerCase().includes(keyword)) return true
  if (row.body.toLowerCase().includes(keyword)) return true
  return db.post_tags.some(
    (pt) => pt.post_id === row.id && tagNameOf(db, pt.tag_id).toLowerCase().includes(keyword),
  )
}

/** 標籤名稱等於（依 name_key），可選擇限定類別。 */
function matchesTag(db: MockDb, row: PostRow, tag: string, tagCategory?: TagCategory): boolean {
  const key = tag.trim().toLowerCase()
  return db.post_tags.some((pt) => {
    if (pt.post_id !== row.id) return false
    const t = db.tags.find((x) => x.id === pt.tag_id)
    if (!t || t.name_key !== key) return false
    return tagCategory === undefined || t.category === tagCategory
  })
}

function commentRow(db: MockDb, id: number): PostCommentRow | undefined {
  return db.post_comments.find((c) => c.id === id)
}

// ---------- handlers ----------

export const postsMock: PostsApi = {
  listPosts: (q: PostQuery) =>
    read(() => {
      const me = requireMe()
      const db = getDb()
      const keyword = q.q?.trim().toLowerCase()

      let rows = db.posts.filter((row) => {
        if (keyword && !matchesKeyword(db, row, keyword)) return false
        if (q.category && row.category !== q.category) return false
        if (q.subcategory && row.subcategory !== q.subcategory) return false
        if (q.tag && !matchesTag(db, row, q.tag, q.tag_category)) return false
        if (q.need_type && row.need_type !== q.need_type) return false
        // online 同時包含 any，offline 同理（spec §7.8）
        if (q.mode && row.mode !== q.mode && row.mode !== 'any') return false
        if (q.recruit_status && row.recruit_status !== q.recruit_status) return false
        if (q.author_id !== undefined && row.author_id !== q.author_id) return false
        return true
      })

      // 預設：新→舊（同時間依 id 遞減）
      rows = [...rows].sort((a, b) => {
        if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
        return b.id - a.id
      })
      let summaries: PostSummary[] = rows.map((row) => postSummary(db, me.id, row))
      if (q.sort === 'popular') {
        const score = (s: PostSummary) => s.like_count + s.comment_count
        // Array.prototype.sort 穩定：同分時保留新→舊順序
        summaries = summaries.sort((a, b) => score(b) - score(a))
      }
      return paginate(summaries, q.page, q.page_size)
    }),

  getPost: (id: number) =>
    read(() => {
      const me = requireMe()
      const db = getDb()
      return postDetail(db, me.id, findPost(db, id))
    }),

  createPost: (b: PostCreateIn) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      checkMode(b.mode)
      checkSubcategory(b.category, b.subcategory)
      const title = requireText(b.title, MAX_TITLE)
      const body = requireText(b.body, MAX_BODY)
      const headcount = checkHeadcount(b.category, b.headcount ?? null)
      const tags = resolvePostTags(db, b.tags)

      const now = nowStr()
      const row: PostRow = {
        id: nextId('posts', db),
        author_id: me.id,
        category: b.category,
        subcategory: b.subcategory,
        title,
        body,
        need_type: b.need_type ?? null,
        mode: b.mode,
        time_slots: [...b.time_slots],
        headcount,
        image_url: b.image_url ?? null,
        recruit_status: b.category === 'recruit' ? 'open' : null,
        created_at: now,
        updated_at: now,
      }
      db.posts.push(row)
      replacePostTags(db, row.id, tags)
      return postDetail(db, me.id, row)
    }),

  updatePost: (id: number, b: PostUpdateIn) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      const row = findPost(db, id)
      if (row.author_id !== me.id) fail(403, 'not_author', '只有作者可以編輯此貼文')

      const category = b.category ?? row.category
      const subcategory = b.subcategory ?? row.subcategory
      const mode = b.mode ?? row.mode
      checkMode(mode)
      checkSubcategory(category, subcategory)
      const title = b.title !== undefined ? requireText(b.title, MAX_TITLE) : row.title
      const body = b.body !== undefined ? requireText(b.body, MAX_BODY) : row.body
      // 未給 headcount：仍是 recruit 則沿用舊值；改成其他分類則清為 null
      const rawHeadcount =
        b.headcount !== undefined ? b.headcount : category === 'recruit' ? row.headcount : null
      const headcount = checkHeadcount(category, rawHeadcount)
      const tags = b.tags !== undefined ? resolvePostTags(db, b.tags) : null

      // 切換分類：離開 recruit → 清 recruit_status；進入 recruit → 設 open
      let recruitStatus: RecruitStatus | null = null
      if (category === 'recruit') {
        recruitStatus = row.category === 'recruit' ? row.recruit_status ?? 'open' : 'open'
      }

      row.category = category
      row.subcategory = subcategory
      row.title = title
      row.body = body
      row.need_type = b.need_type !== undefined ? b.need_type : row.need_type
      row.mode = mode
      if (b.time_slots !== undefined) row.time_slots = [...b.time_slots]
      row.headcount = headcount
      row.image_url = b.image_url !== undefined ? b.image_url : row.image_url
      row.recruit_status = recruitStatus
      row.updated_at = nowStr()
      if (tags !== null) replacePostTags(db, row.id, tags)
      return postDetail(db, me.id, row)
    }),

  updatePostStatus: (id: number, b: PostStatusIn) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      const row = findPost(db, id)
      if (row.author_id !== me.id) fail(403, 'not_author', '只有作者可以編輯此貼文')
      if (row.category !== 'recruit') fail(400, 'not_recruit_post', '只有招募貼文可以設定招募狀態')
      if (!RECRUIT_STATUSES.includes(b.recruit_status)) fail(422, 'validation_error', '輸入資料格式錯誤')
      row.recruit_status = b.recruit_status
      row.updated_at = nowStr()
      return postDetail(db, me.id, row)
    }),

  deletePost: (id: number) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      const row = findPost(db, id)
      if (row.author_id !== me.id) fail(403, 'not_author', '只有作者可以刪除此貼文')
      removeWhere(db.posts, (p) => p.id === id)
      removeWhere(db.post_tags, (pt) => pt.post_id === id)
      removeWhere(db.post_likes, (l) => l.post_id === id)
      removeWhere(db.post_comments, (c) => c.post_id === id)
      removeWhere(db.saved_posts, (s) => s.post_id === id)
      // 邀請的 post_id 為 SET NULL（spec §4.3）
      for (const inv of db.invitations) {
        if (inv.post_id === id) inv.post_id = null
      }
    }),

  likePost: (id: number) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      findPost(db, id)
      if (!db.post_likes.some((l) => l.post_id === id && l.user_id === me.id)) {
        db.post_likes.push({ post_id: id, user_id: me.id, created_at: nowStr() })
      }
      return likeOut(db, id, me.id)
    }),

  unlikePost: (id: number) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      findPost(db, id)
      removeWhere(db.post_likes, (l) => l.post_id === id && l.user_id === me.id)
      return likeOut(db, id, me.id)
    }),

  savePost: (id: number) =>
    write((): SaveOut => {
      const me = requireMe()
      const db = getDb()
      findPost(db, id)
      if (!db.saved_posts.some((s) => s.post_id === id && s.user_id === me.id)) {
        db.saved_posts.push({ user_id: me.id, post_id: id, created_at: nowStr() })
      }
      return { saved: true }
    }),

  unsavePost: (id: number) =>
    write((): SaveOut => {
      const me = requireMe()
      const db = getDb()
      findPost(db, id)
      removeWhere(db.saved_posts, (s) => s.post_id === id && s.user_id === me.id)
      return { saved: false }
    }),

  listComments: (postId: number) =>
    read((): Comment[] => {
      requireMe()
      const db = getDb()
      findPost(db, postId)
      return comments(db, postId)
    }),

  addComment: (postId: number, b: CommentCreateIn) =>
    write((): Comment => {
      const me = requireMe()
      const db = getDb()
      findPost(db, postId)
      const body = requireText(b.body, MAX_COMMENT)

      // 回覆的回覆歸到頂層（spec §7.8）：只允許一層
      let parentId: number | null = null
      if (b.parent_id !== undefined && b.parent_id !== null) {
        const parent = commentRow(db, b.parent_id)
        if (!parent || parent.post_id !== postId) fail(404, 'not_found', '找不到要回覆的留言')
        parentId = parent.parent_id ?? parent.id
      }

      const row: PostCommentRow = {
        id: nextId('post_comments', db),
        post_id: postId,
        author_id: me.id,
        parent_id: parentId,
        body,
        created_at: nowStr(),
      }
      db.post_comments.push(row)
      return {
        id: row.id,
        post_id: row.post_id,
        author: userSummary(db, me.id),
        parent_id: row.parent_id,
        body: row.body,
        created_at: row.created_at,
        replies: [],
      }
    }),

  deleteComment: (id: number) =>
    write(() => {
      const me = requireMe()
      const db = getDb()
      const row = commentRow(db, id) ?? fail(404, 'not_found', '找不到此留言')
      const post = db.posts.find((p) => p.id === row.post_id)
      if (row.author_id !== me.id && post?.author_id !== me.id) {
        fail(403, 'not_author', '只有留言作者或貼文作者可以刪除留言')
      }
      // 連同回覆一起刪除
      removeWhere(db.post_comments, (c) => c.id === id || c.parent_id === id)
    }),

  listSavedPosts: () =>
    read((): PostSummary[] => {
      const me = requireMe()
      const db = getDb()
      return db.saved_posts
        .filter((s) => s.user_id === me.id)
        .sort((a, b) => {
          if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
          return b.post_id - a.post_id
        })
        .flatMap((s) => {
          const row = db.posts.find((p) => p.id === s.post_id)
          return row ? [postSummary(db, me.id, row)] : []
        })
    }),
}
