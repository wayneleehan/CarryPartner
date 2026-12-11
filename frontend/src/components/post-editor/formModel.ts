// 發布／編輯貼文表單的純邏輯（不含 Vue）：狀態、驗證、送出 payload。
import type {
  PostCategory,
  PostCreateIn,
  PostDetail,
  PostMode,
  RecruitStatus,
  TagCategory,
  TagInput,
  TimeSlot,
} from '@/api/types'
import { NEED_PRESETS, POST_CATEGORY_LABELS, POST_SUBCATEGORIES } from '@/constants'

// 標籤類別限制（spec §4.5：貼文標籤只允許內容類別）
export const CONTENT_TAG_CATEGORIES: TagCategory[] = ['course', 'skill', 'sport', 'language', 'interest']
export const TAG_MAX = 10

// 「其他」需求類型的哨兵值（不會被存進資料庫）
export const OTHER_NEED = '__other__'

export const TITLE_MAX = 100
export const BODY_MAX = 5000
export const NEED_TYPE_MAX = 40
export const HEADCOUNT_MIN = 1
export const HEADCOUNT_MAX = 50

// 欄位名稱採後端 snake_case，方便直接對應 422 的 loc
export const POST_FIELD_ORDER = [
  'category',
  'subcategory',
  'title',
  'body',
  'need_type',
  'mode',
  'time_slots',
  'headcount',
  'recruit_status',
  'tags',
  'image_url',
] as const
export type PostFieldKey = (typeof POST_FIELD_ORDER)[number]
export type PostFormErrors = Partial<Record<PostFieldKey, string>>

export interface PostFormState {
  category: PostCategory | null
  subcategory: string
  title: string
  body: string
  /** '' 未選；NEED_PRESETS 之一；或 OTHER_NEED（使用 needCustom） */
  needChoice: string
  needCustom: string
  mode: PostMode
  timeSlots: TimeSlot[]
  /** 字串存放，空字串代表未填（避免 input 清空時變成 NaN） */
  headcount: string
  recruitStatus: RecruitStatus
  tags: TagInput[]
  imageUrl: string | null
}

// 計算字數用 code point（與後端 Python len 一致，中文一字算一）
export function charCount(text: string): number {
  return Array.from(text).length
}

export function isPostCategory(value: unknown): value is PostCategory {
  return typeof value === 'string' && Object.keys(POST_CATEGORY_LABELS).includes(value)
}

export function createEmptyForm(category: PostCategory | null = null): PostFormState {
  return {
    category,
    subcategory: '',
    title: '',
    body: '',
    needChoice: '',
    needCustom: '',
    mode: 'any',
    timeSlots: [],
    headcount: '',
    recruitStatus: 'open',
    tags: [],
    imageUrl: null,
  }
}

export function formFromPost(post: PostDetail): PostFormState {
  const needType = post.need_type
  const isPreset = needType !== null && NEED_PRESETS.includes(needType)
  return {
    category: post.category,
    subcategory: post.subcategory,
    title: post.title,
    body: post.body,
    needChoice: needType === null ? '' : isPreset ? needType : OTHER_NEED,
    needCustom: needType !== null && !isPreset ? needType : '',
    mode: post.mode,
    timeSlots: [...post.time_slots],
    headcount: post.headcount === null ? '' : String(post.headcount),
    recruitStatus: post.recruit_status ?? 'open',
    tags: post.tags.map((tag) => ({ name: tag.name, category: tag.category })),
    imageUrl: post.image_url,
  }
}

/** 切換分類：子分類必定清空；離開 recruit 時清掉人數；進入 recruit 時狀態預設 open。 */
export function withCategory(form: PostFormState, next: PostCategory): PostFormState {
  if (form.category === next) return form
  const isRecruit = next === 'recruit'
  return {
    ...form,
    category: next,
    subcategory: '',
    headcount: isRecruit ? form.headcount : '',
    recruitStatus: isRecruit ? 'open' : form.recruitStatus,
  }
}

export function validatePostForm(form: PostFormState): PostFormErrors {
  const errors: PostFormErrors = {}

  if (!form.category) {
    errors.category = '請選擇分類'
  } else if (!POST_SUBCATEGORIES[form.category].includes(form.subcategory)) {
    errors.subcategory = '請選擇子分類'
  }

  const title = form.title.trim()
  if (!title) {
    errors.title = '請輸入標題'
  } else if (charCount(title) > TITLE_MAX) {
    errors.title = `標題最多 ${TITLE_MAX} 字`
  }

  const body = form.body.trim()
  if (!body) {
    errors.body = '請輸入內容'
  } else if (charCount(body) > BODY_MAX) {
    errors.body = `內容最多 ${BODY_MAX} 字`
  }

  if (form.needChoice === OTHER_NEED) {
    const custom = form.needCustom.trim()
    if (!custom) {
      errors.need_type = '請輸入需求類型'
    } else if (charCount(custom) > NEED_TYPE_MAX) {
      errors.need_type = `需求類型最多 ${NEED_TYPE_MAX} 字`
    }
  }

  if (form.category === 'recruit' && form.headcount.trim() !== '') {
    const n = Number(form.headcount)
    if (!Number.isInteger(n) || n < HEADCOUNT_MIN || n > HEADCOUNT_MAX) {
      errors.headcount = `人數需為 ${HEADCOUNT_MIN}–${HEADCOUNT_MAX} 的整數`
    }
  }

  return errors
}

function needTypeOf(form: PostFormState): string | null {
  if (form.needChoice === OTHER_NEED) return form.needCustom.trim() || null
  return form.needChoice || null
}

/** 僅在 validatePostForm 通過後呼叫。 */
export function buildPostPayload(form: PostFormState): PostCreateIn {
  if (!form.category) throw new Error('buildPostPayload 需要先通過驗證')
  const isRecruit = form.category === 'recruit'
  return {
    category: form.category,
    subcategory: form.subcategory,
    title: form.title.trim(),
    body: form.body.trim(),
    tags: form.tags.map((tag) => ({ name: tag.name, category: tag.category })),
    need_type: needTypeOf(form),
    mode: form.mode,
    time_slots: [...form.timeSlots],
    headcount: isRecruit && form.headcount.trim() !== '' ? Number(form.headcount) : null,
    image_url: form.imageUrl,
  }
}

/** 用來判斷是否有未儲存的變更。 */
export function snapshotPostForm(form: PostFormState): string {
  return JSON.stringify(form)
}
