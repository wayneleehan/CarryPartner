import { beforeEach, describe, expect, it } from 'vitest'
import { setToken } from '@/api/token'
import { PRESET_TAGS } from '@/constants'
import { useMockSession } from '../testing'
import { authMock } from './auth'
import { profileMock } from './profile'

/** 註冊一位全新使用者並切換為目前登入者（profile 尚未完成）。 */
async function signUpFresh(): Promise<number> {
  const out = await authMock.register({
    username: 'freshprofile',
    email: 'fresh.profile@example.com',
    password: 'abcd1234',
    nickname: '新人',
  })
  setToken(out.access_token)
  return out.user.id
}

describe('profileMock', () => {
  beforeEach(() => {
    useMockSession()
  })

  describe('updateProfile', () => {
    it('只更新有給的欄位，其餘保留', async () => {
      const before = await authMock.fetchMe()
      const me = await profileMock.updateProfile({ bio: '會寫 Python', grade: '大三' })
      expect(me.bio).toBe('會寫 Python')
      expect(me.grade).toBe('大三')
      expect(me.nickname).toBe(before.nickname)
      expect(me.school).toBe(before.school)
      expect(me.collab_modes).toEqual(before.collab_modes)
    })

    it('grade 不在清單 → 422 validation_error', async () => {
      await expect(profileMock.updateProfile({ grade: '高一' as never })).rejects.toMatchObject({
        status: 422,
        code: 'validation_error',
      })
    })

    it('bio 超過 500 字 → 422', async () => {
      await expect(profileMock.updateProfile({ bio: 'x'.repeat(501) })).rejects.toMatchObject({
        status: 422,
        code: 'validation_error',
      })
    })

    it('collab_modes 有非法值 → 422', async () => {
      await expect(
        profileMock.updateProfile({ collab_modes: ['martian' as never] }),
      ).rejects.toMatchObject({ status: 422 })
    })

    it('補齊資料與標籤後 profile_completed 變 true', async () => {
      await signUpFresh()
      await profileMock.updateProfile({ school: '政大', department: '資管', grade: '大二' })
      expect((await authMock.fetchMe()).profile_completed).toBe(false)
      await profileMock.addMyTag({ name: '微積分', category: 'course', kind: 'have' })
      expect((await authMock.fetchMe()).profile_completed).toBe(false)
      await profileMock.addMyTag({ name: '日文口說', category: 'language', kind: 'want' })
      expect((await authMock.fetchMe()).profile_completed).toBe(true)
    })
  })

  describe('tags', () => {
    it('trait 只能 have：設為 want → 422 invalid_tag_kind', async () => {
      await expect(
        profileMock.addMyTag({ name: '細心', category: 'trait', kind: 'want' }),
      ).rejects.toMatchObject({ status: 422, code: 'invalid_tag_kind' })
    })

    it('need 只能 want：設為 have → 422 invalid_tag_kind', async () => {
      await expect(
        profileMock.addMyTag({ name: '找讀書夥伴', category: 'need', kind: 'have' }),
      ).rejects.toMatchObject({ status: 422, code: 'invalid_tag_kind' })
    })

    it('同 tag 同 kind 重複新增 → 409 tag_exists；同 tag 不同 kind 可以', async () => {
      await signUpFresh()
      const first = await profileMock.addMyTag({ name: '日文', category: 'language', kind: 'have' })
      expect(first.tag.name).toBe('日文')
      await expect(
        profileMock.addMyTag({ name: '日文', category: 'language', kind: 'have' }),
      ).rejects.toMatchObject({ status: 409, code: 'tag_exists', detail: '已加入過這個標籤' })
      const asWant = await profileMock.addMyTag({ name: '日文', category: 'language', kind: 'want' })
      expect(asWant.kind).toBe('want')
      expect(asWant.tag.id).toBe(first.tag.id)
    })

    it('listMyTags 依類別順序（§5.2）、need 殿後，再依 id', async () => {
      await signUpFresh()
      await profileMock.addMyTag({ name: '找人', category: 'need', kind: 'want' })
      await profileMock.addMyTag({ name: '運動A', category: 'sport', kind: 'have' })
      await profileMock.addMyTag({ name: '課程A', category: 'course', kind: 'have' })
      const cats = (await profileMock.listMyTags()).map((t) => t.tag.category)
      expect(cats).toEqual(['course', 'sport', 'need'])
    })

    it('updateMyTag 改名成既有標籤、同 kind → 409 tag_exists', async () => {
      await signUpFresh()
      await profileMock.addMyTag({ name: 'Python', category: 'skill', kind: 'have' })
      const second = await profileMock.addMyTag({ name: 'Excel', category: 'skill', kind: 'have' })
      await expect(profileMock.updateMyTag(second.id, { name: 'python' })).rejects.toMatchObject({
        status: 409,
        code: 'tag_exists',
      })
    })

    it('updateMyTag 改名會換成同類別的標籤；只改 note 不換標籤', async () => {
      await signUpFresh()
      const row = await profileMock.addMyTag({ name: '舊名', category: 'interest', kind: 'have' })
      const renamed = await profileMock.updateMyTag(row.id, { name: '  攝影  ' })
      expect(renamed.tag.name).toBe('攝影')
      expect(renamed.tag.category).toBe('interest')
      const noted = await profileMock.updateMyTag(row.id, { note: '週末常拍' })
      expect(noted.tag.id).toBe(renamed.tag.id)
      expect(noted.note).toBe('週末常拍')
    })

    it('updateMyTag 改成 trait 的 want → 422 invalid_tag_kind', async () => {
      await signUpFresh()
      const row = await profileMock.addMyTag({ name: '細心', category: 'trait', kind: 'have' })
      await expect(profileMock.updateMyTag(row.id, { kind: 'want' })).rejects.toMatchObject({
        status: 422,
        code: 'invalid_tag_kind',
      })
    })

    it('不是自己的標籤 → 404 not_found（update 與 delete）', async () => {
      const demoTag = (await profileMock.listMyTags())[0]
      await signUpFresh()
      await expect(profileMock.updateMyTag(demoTag.id, { note: 'x' })).rejects.toMatchObject({
        status: 404,
        code: 'not_found',
      })
      await expect(profileMock.deleteMyTag(demoTag.id)).rejects.toMatchObject({
        status: 404,
        code: 'not_found',
      })
    })

    it('每個 kind 上限 40 → 第 41 個 422 too_many_tags', async () => {
      await signUpFresh()
      for (let i = 1; i <= 40; i++) {
        await profileMock.addMyTag({ name: `興趣${i}`, category: 'interest', kind: 'want' })
      }
      await expect(
        profileMock.addMyTag({ name: '興趣41', category: 'interest', kind: 'want' }),
      ).rejects.toMatchObject({ status: 422, code: 'too_many_tags' })
      // 另一種 kind 不受影響
      await expect(
        profileMock.addMyTag({ name: '興趣41', category: 'interest', kind: 'have' }),
      ).resolves.toMatchObject({ kind: 'have' })
    })

    it('deleteMyTag 刪除後再刪 → 404', async () => {
      const row = await profileMock.addMyTag({ name: '刪我', category: 'interest', kind: 'have' })
      await profileMock.deleteMyTag(row.id)
      const ids = (await profileMock.listMyTags()).map((t) => t.id)
      expect(ids).not.toContain(row.id)
      await expect(profileMock.deleteMyTag(row.id)).rejects.toMatchObject({ status: 404 })
    })
  })

  describe('searchTags', () => {
    it('category 篩選；preset 標籤排在最前；limit 夾在 1–50', async () => {
      const language = await profileMock.searchTags({ category: 'language' })
      expect(language.length).toBeGreaterThan(0)
      expect(language.every((t) => t.category === 'language')).toBe(true)
      expect(PRESET_TAGS.language).toContain(language[0].name)

      const capped = await profileMock.searchTags({ limit: 3 })
      expect(capped).toHaveLength(3)
      const huge = await profileMock.searchTags({ limit: 500 })
      expect(huge.length).toBeLessThanOrEqual(50)
    })

    it('q 以 name_key 做不分大小寫的包含比對', async () => {
      await profileMock.addMyTag({ name: 'ZetaLang', category: 'language', kind: 'want' })
      const res = await profileMock.searchTags({ q: 'ZETA' })
      expect(res.map((t) => t.name)).toEqual(['ZetaLang'])
    })

    it('非法 category → 422', async () => {
      await expect(profileMock.searchTags({ category: 'food' as never })).rejects.toMatchObject({
        status: 422,
      })
    })
  })
})
