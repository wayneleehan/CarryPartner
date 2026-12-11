import type {
  CommunityCategory,
  CommunityCreateIn,
  CommunityDetail,
  TagCategory,
  TagInput,
  Visibility,
} from '@/api/types'

// 社群可關聯的標籤類別（後端 community_tags 允許值，spec §4.6）
export const COMMUNITY_TAG_CATEGORIES: TagCategory[] = [
  'course',
  'skill',
  'sport',
  'language',
  'interest',
]

export const COMMUNITY_NAME_MAX = 50
export const COMMUNITY_DESCRIPTION_MAX = 2000
export const COMMUNITY_GOAL_MAX = 500
export const COMMUNITY_MEMBERS_MIN = 2
export const COMMUNITY_MEMBERS_MAX = 500
export const COMMUNITY_TAGS_MAX = 10

/** 表單草稿：數字欄位保留字串，送出前才轉型。 */
export interface CommunityDraft {
  name: string
  avatar_url: string | null
  category: CommunityCategory | ''
  tags: TagInput[]
  description: string
  goal_text: string
  max_members: string
  visibility: Visibility
}

export type CommunityDraftField = 'name' | 'category' | 'description' | 'goal_text' | 'max_members'
export type CommunityDraftErrors = Partial<Record<CommunityDraftField, string>>

export function blankDraft(): CommunityDraft {
  return {
    name: '',
    avatar_url: null,
    category: '',
    tags: [],
    description: '',
    goal_text: '',
    max_members: '50',
    visibility: 'public',
  }
}

export function draftFrom(initial: CommunityCreateIn): CommunityDraft {
  return {
    name: initial.name,
    avatar_url: initial.avatar_url ?? null,
    category: initial.category,
    tags: initial.tags.map((t) => ({ name: t.name, category: t.category })),
    description: initial.description,
    goal_text: initial.goal_text ?? '',
    max_members: String(initial.max_members),
    visibility: initial.visibility,
  }
}

/** 把社群詳情轉成編輯表單的初始值。 */
export function communityToInput(detail: CommunityDetail): CommunityCreateIn {
  return {
    name: detail.name,
    avatar_url: detail.avatar_url,
    category: detail.category,
    tags: detail.tags.map((t) => ({ name: t.name, category: t.category })),
    description: detail.description,
    goal_text: detail.goal_text,
    max_members: detail.max_members,
    visibility: detail.visibility,
  }
}

export function validateDraft(d: CommunityDraft): CommunityDraftErrors {
  const errors: CommunityDraftErrors = {}

  const name = d.name.trim()
  if (!name) errors.name = '請輸入社群名稱'
  else if (name.length > COMMUNITY_NAME_MAX) errors.name = `名稱最多 ${COMMUNITY_NAME_MAX} 字`

  if (!d.category) errors.category = '請選擇社群分類'

  const description = d.description.trim()
  if (!description) errors.description = '請輸入社群簡介'
  else if (description.length > COMMUNITY_DESCRIPTION_MAX) {
    errors.description = `簡介最多 ${COMMUNITY_DESCRIPTION_MAX} 字`
  }

  if (d.goal_text.trim().length > COMMUNITY_GOAL_MAX) {
    errors.goal_text = `目標最多 ${COMMUNITY_GOAL_MAX} 字`
  }

  const raw = d.max_members.trim()
  const members = Number(raw)
  if (!/^\d+$/.test(raw) || members < COMMUNITY_MEMBERS_MIN || members > COMMUNITY_MEMBERS_MAX) {
    errors.max_members = `人數上限請輸入 ${COMMUNITY_MEMBERS_MIN}–${COMMUNITY_MEMBERS_MAX} 的整數`
  }

  return errors
}

/** 只在 validateDraft 沒有錯誤時呼叫。 */
export function draftToPayload(d: CommunityDraft): CommunityCreateIn {
  return {
    name: d.name.trim(),
    avatar_url: d.avatar_url,
    category: d.category as CommunityCategory,
    tags: d.tags.map((t) => ({ name: t.name, category: t.category })),
    description: d.description.trim(),
    goal_text: d.goal_text.trim(),
    max_members: Number(d.max_members),
    visibility: d.visibility,
  }
}
