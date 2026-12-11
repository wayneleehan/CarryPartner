// F20 共用小工具：URL query 解析、錯誤文字、人物搜尋參數轉換。
import type { LocationQuery, LocationQueryRaw, LocationQueryValue } from 'vue-router'
import { ApiError } from '@/api/errors'
import type { CollabMode, ExploreTopic, Grade, PeopleQuery, TimeSlot } from '@/api/types'

export type FilterValues = Record<string, string>

/** 人物搜尋的所有 URL 條件（與 PeopleQuery 的鍵同名；sort 另外處理）。 */
export const PEOPLE_FILTER_KEYS = [
  'q', 'course', 'skill', 'interest', 'language', 'need', 'school', 'department',
  'grade', 'mode', 'slot', 'topic', 'sort',
] as const

export function firstString(value: LocationQueryValue | LocationQueryValue[] | undefined): string {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' ? v : ''
}

export function toErrorText(err: unknown): string {
  if (err instanceof ApiError && err.detail) return err.detail
  return '發生錯誤，請稍後再試'
}

/** 只保留非空的人物搜尋條件（URL 與表單共用）。 */
/** 搜尋關鍵字與文字條件的上限（字元數，與後端 q 1–50 字一致）。 */
export const TEXT_MAX = 50

export function clampText(text: string): string {
  return text.trim().slice(0, TEXT_MAX)
}

export function readFilters(query: LocationQuery): FilterValues {
  const out: FilterValues = {}
  for (const key of PEOPLE_FILTER_KEYS) {
    const v = key === 'q' ? clampText(firstString(query[key])) : firstString(query[key])
    if (v) out[key] = v
  }
  return out
}

export function writeQuery(values: FilterValues): LocationQueryRaw {
  const out: LocationQueryRaw = {}
  for (const key of PEOPLE_FILTER_KEYS) {
    const v = values[key]
    if (v) out[key] = v
  }
  return out
}

export function toPeopleQuery(values: FilterValues, page: number, pageSize: number): PeopleQuery {
  return {
    q: values.q,
    course: values.course,
    skill: values.skill,
    interest: values.interest,
    language: values.language,
    need: values.need,
    school: values.school,
    department: values.department,
    grade: values.grade as Grade | undefined,
    mode: values.mode as CollabMode | undefined,
    slot: values.slot as TimeSlot | undefined,
    topic: values.topic as ExploreTopic | undefined,
    sort: values.sort === 'newest' ? 'newest' : 'match',
    page,
    page_size: pageSize,
  }
}
