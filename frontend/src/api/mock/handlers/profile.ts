// Mock 我的 Profile 與標籤 handler（spec §4.1、§4.2、§5.2、§7.2）。
import type { ProfileApi } from '@/api/contracts'
import type { CollabMode, Me, TagCategory, TagKind, TagRef, TimeSlot, UserTag } from '@/api/types'
import {
  COLLAB_MODE_LABELS,
  GRADES,
  TAG_CATEGORY_LABELS,
  TAG_CATEGORY_ORDER,
  TIME_SLOT_LABELS,
} from '@/constants'
import { nowStr } from '../clock'
import { requireMe } from '../context'
import { ensureTag, getDb, nextId } from '../db'
import { fail, read, write } from '../respond'
import { tagCategory, tagRef } from '../serializers/base'
import { me as meSerializer, userTag } from '../serializers/people'
import type { MockDb, TagRow, UserTagRow } from '../schema'

const NICKNAME_MAX = 30
const SCHOOL_MAX = 50
const BIO_MAX = 500
const TAG_NAME_MAX = 40
const NOTE_MAX = 100
const MAX_TAGS_PER_KIND = 40
const CATEGORY_ORDER: TagCategory[] = [...TAG_CATEGORY_ORDER, 'need']
const COLLAB_MODES = Object.keys(COLLAB_MODE_LABELS) as CollabMode[]
const TIME_SLOTS = Object.keys(TIME_SLOT_LABELS) as TimeSlot[]
const CATEGORIES = Object.keys(TAG_CATEGORY_LABELS) as TagCategory[]

function invalidInput(): never {
  return fail(422, 'validation_error', '輸入資料格式錯誤')
}

/** §7.2：trait 只能 have；need 只能 want。 */
function checkKind(category: TagCategory, kind: TagKind): void {
  if ((category === 'trait' && kind === 'want') || (category === 'need' && kind === 'have')) {
    fail(422, 'invalid_tag_kind', '個人特質只能設為已具備，需求標籤只能設為想要')
  }
}

function cleanTagName(raw: string): string {
  const name = raw.trim()
  if (name.length < 1 || name.length > TAG_NAME_MAX) {
    fail(422, 'invalid_tag_name', '標籤名稱需為 1–40 字')
  }
  return name
}

function assertNote(note: string): void {
  if (note.length > NOTE_MAX) invalidInput()
}

/** 不建立新標籤，只查同類別、同 name_key 的既有標籤。 */
function findTag(db: MockDb, category: TagCategory, name: string): TagRow | undefined {
  const key = name.trim().toLowerCase()
  return db.tags.find((t) => t.category === category && t.name_key === key)
}

function countKind(db: MockDb, userId: number, kind: TagKind): number {
  return db.user_tags.filter((ut) => ut.user_id === userId && ut.kind === kind).length
}

function myTagRow(db: MockDb, userId: number, id: number): UserTagRow {
  const row = db.user_tags.find((ut) => ut.id === id && ut.user_id === userId)
  if (!row) fail(404, 'not_found', '找不到資料')
  return row
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

export const profileMock: ProfileApi = {
  updateProfile: (b) =>
    write<Me>(() => {
      const user = requireMe()
      const nickname = b.nickname?.trim()
      if (nickname !== undefined && (nickname.length < 1 || nickname.length > NICKNAME_MAX)) {
        invalidInput()
      }
      if (b.school !== undefined && b.school.length > SCHOOL_MAX) invalidInput()
      if (b.department !== undefined && b.department.length > SCHOOL_MAX) invalidInput()
      if (b.grade !== undefined && b.grade !== '' && !GRADES.includes(b.grade)) invalidInput()
      if (b.bio !== undefined && b.bio.length > BIO_MAX) invalidInput()
      if (b.collab_modes !== undefined && !b.collab_modes.every((m) => COLLAB_MODES.includes(m))) {
        invalidInput()
      }
      if (b.time_slots !== undefined && !b.time_slots.every((s) => TIME_SLOTS.includes(s))) {
        invalidInput()
      }

      if (nickname !== undefined) user.nickname = nickname
      if (b.avatar_url !== undefined) user.avatar_url = b.avatar_url
      if (b.school !== undefined) user.school = b.school
      if (b.department !== undefined) user.department = b.department
      if (b.grade !== undefined) user.grade = b.grade
      if (b.bio !== undefined) user.bio = b.bio
      if (b.collab_modes !== undefined) user.collab_modes = [...b.collab_modes]
      if (b.time_slots !== undefined) user.time_slots = [...b.time_slots]
      user.updated_at = nowStr()
      return meSerializer(getDb(), user.id)
    }),

  listMyTags: () =>
    read<UserTag[]>(() => {
      const db = getDb()
      const userId = requireMe().id
      const rank = (ut: UserTagRow) => CATEGORY_ORDER.indexOf(tagCategory(db, ut.tag_id))
      return db.user_tags
        .filter((ut) => ut.user_id === userId)
        .sort((a, b) => rank(a) - rank(b) || a.id - b.id)
        .map((ut) => userTag(db, ut))
    }),

  addMyTag: (b) =>
    write<UserTag>(() => {
      const db = getDb()
      const userId = requireMe().id
      checkKind(b.category, b.kind)
      const name = cleanTagName(b.name)
      const note = b.note ?? ''
      assertNote(note)

      // 先檢查、後變更：任何錯誤都不能留下半成品（例如剛建立的標籤）。
      const existing = findTag(db, b.category, name)
      if (
        existing &&
        db.user_tags.some((ut) => ut.user_id === userId && ut.tag_id === existing.id && ut.kind === b.kind)
      ) {
        fail(409, 'tag_exists', '已加入過這個標籤')
      }
      if (countKind(db, userId, b.kind) >= MAX_TAGS_PER_KIND) {
        fail(422, 'too_many_tags', '每種類型最多 40 個標籤')
      }

      const tag = ensureTag(db, b.category, name)
      const row: UserTagRow = {
        id: nextId('user_tags', db),
        user_id: userId,
        tag_id: tag.id,
        kind: b.kind,
        note,
        created_at: nowStr(),
      }
      db.user_tags.push(row)
      return userTag(db, row)
    }),

  updateMyTag: (id, b) =>
    write<UserTag>(() => {
      const db = getDb()
      const userId = requireMe().id
      const row = myTagRow(db, userId, id)
      const category = tagCategory(db, row.tag_id)
      const kind = b.kind ?? row.kind
      checkKind(category, kind)
      if (b.note !== undefined) assertNote(b.note)

      // 改名 ＝ 同類別重新解析成標籤（spec §7.2）；沒有改名則沿用原標籤。
      const name = b.name !== undefined ? cleanTagName(b.name) : null
      const target = name !== null ? findTag(db, category, name) : undefined
      const targetTagId = name === null ? row.tag_id : (target?.id ?? null)
      if (
        targetTagId !== null &&
        db.user_tags.some(
          (ut) =>
            ut.id !== row.id && ut.user_id === userId && ut.tag_id === targetTagId && ut.kind === kind,
        )
      ) {
        fail(409, 'tag_exists', '已加入過這個標籤')
      }
      if (kind !== row.kind && countKind(db, userId, kind) >= MAX_TAGS_PER_KIND) {
        fail(422, 'too_many_tags', '每種類型最多 40 個標籤')
      }

      if (name !== null) row.tag_id = ensureTag(db, category, name).id
      row.kind = kind
      if (b.note !== undefined) row.note = b.note
      return userTag(db, row)
    }),

  deleteMyTag: (id) =>
    write<void>(() => {
      const db = getDb()
      const row = myTagRow(db, requireMe().id, id)
      db.user_tags.splice(db.user_tags.indexOf(row), 1)
    }),

  searchTags: (p) =>
    read<TagRef[]>(() => {
      const db = getDb()
      if (p.category !== undefined && !CATEGORIES.includes(p.category)) {
        fail(422, 'invalid_tag_category', '標籤類別不合法')
      }
      const limit = clamp(Math.floor(p.limit ?? 20), 1, 50)
      const q = (p.q ?? '').trim().toLowerCase()

      const usage = new Map<number, number>()
      for (const ut of db.user_tags) usage.set(ut.tag_id, (usage.get(ut.tag_id) ?? 0) + 1)

      // 排序：preset 優先 → 被使用次數遞減 → 名稱
      return db.tags
        .filter(
          (t) =>
            (p.category === undefined || t.category === p.category) &&
            (q === '' || t.name_key.includes(q)),
        )
        .sort(
          (a, b) =>
            Number(b.is_preset) - Number(a.is_preset) ||
            (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) ||
            (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
        )
        .slice(0, limit)
        .map((t) => tagRef(db, t.id))
    }),
}
