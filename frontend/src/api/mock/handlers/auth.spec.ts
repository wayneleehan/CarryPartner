import { beforeEach, describe, expect, it } from 'vitest'
import { getToken, setToken } from '@/api/token'
import { DEMO_PASSWORD, DEMO_USER_ID } from '../ids'
import { getDb } from '../db'
import { useMockSession } from '../testing'
import { authMock } from './auth'

const NEW_PASSWORD = 'newpass123'

describe('authMock', () => {
  beforeEach(() => {
    useMockSession()
  })

  describe('login', () => {
    it('demo 帳號登入回傳 token 與 Me', async () => {
      const out = await authMock.login({ login: 'demo', password: DEMO_PASSWORD })
      expect(out.token_type).toBe('bearer')
      expect(out.access_token).toBe(`mock:${DEMO_USER_ID}`)
      expect(out.user.id).toBe(DEMO_USER_ID)
      expect(out.user.username).toBe('demo')
      expect(out.user.profile_completed).toBe(true)
    })

    it('username 與 email 皆可，且不分大小寫', async () => {
      const byUpper = await authMock.login({ login: 'DEMO', password: DEMO_PASSWORD })
      const byEmail = await authMock.login({ login: 'Demo@Demo.Curry.TW', password: DEMO_PASSWORD })
      expect(byUpper.user.id).toBe(DEMO_USER_ID)
      expect(byEmail.user.id).toBe(DEMO_USER_ID)
    })

    it('密碼錯誤 → 401 invalid_credentials', async () => {
      await expect(authMock.login({ login: 'demo', password: 'wrong123' })).rejects.toMatchObject({
        status: 401,
        code: 'invalid_credentials',
        detail: '帳號或密碼錯誤',
      })
    })
  })

  describe('register', () => {
    it('成功註冊回傳 token，profile 尚未完成', async () => {
      const out = await authMock.register({
        username: 'NewUser_1',
        email: 'New@Example.com',
        password: NEW_PASSWORD,
        nickname: '新同學',
      })
      expect(out.user.username).toBe('newuser_1')
      expect(out.user.email).toBe('new@example.com')
      expect(out.user.nickname).toBe('新同學')
      expect(out.user.profile_completed).toBe(false)
      expect(out.access_token).toMatch(/^mock:\d+$/)
      // 新帳號可以立刻用 username 登入
      const again = await authMock.login({ login: 'newuser_1', password: NEW_PASSWORD })
      expect(again.user.id).toBe(out.user.id)
    })

    it('username 格式錯誤 → 422 invalid_username', async () => {
      await expect(
        authMock.register({ username: 'ab', email: 'a@b.co', password: NEW_PASSWORD, nickname: 'A' }),
      ).rejects.toMatchObject({ status: 422, code: 'invalid_username' })
    })

    it('username 重複（不分大小寫）→ 409 username_taken', async () => {
      await expect(
        authMock.register({
          username: 'DEMO',
          email: 'fresh@example.com',
          password: NEW_PASSWORD,
          nickname: 'X',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'username_taken', detail: '此使用者名稱已被使用' })
    })

    it('email 重複 → 409 email_taken', async () => {
      await expect(
        authMock.register({
          username: 'freshname',
          email: 'DEMO@demo.curry.tw',
          password: NEW_PASSWORD,
          nickname: 'X',
        }),
      ).rejects.toMatchObject({ status: 409, code: 'email_taken', detail: '此 Email 已被註冊' })
    })

    it('密碼缺少數字 → 422 weak_password', async () => {
      await expect(
        authMock.register({
          username: 'freshname',
          email: 'fresh@example.com',
          password: 'abcdefgh',
          nickname: 'X',
        }),
      ).rejects.toMatchObject({ status: 422, code: 'weak_password' })
    })
  })

  describe('fetchMe / logout', () => {
    it('fetchMe 回傳目前登入者', async () => {
      const me = await authMock.fetchMe()
      expect(me.id).toBe(DEMO_USER_ID)
      expect(me.email).toBe('demo@demo.curry.tw')
    })

    it('沒有 token → 401 unauthorized「請先登入」', async () => {
      setToken(null)
      await expect(authMock.fetchMe()).rejects.toMatchObject({
        status: 401,
        code: 'unauthorized',
        detail: '請先登入',
      })
    })

    it('logout 不拋錯', async () => {
      await expect(authMock.logout()).resolves.toBeUndefined()
    })
  })

  describe('changePassword', () => {
    it('舊密碼錯誤 → 400 wrong_password', async () => {
      await expect(
        authMock.changePassword({ current_password: 'nope1234', new_password: NEW_PASSWORD }),
      ).rejects.toMatchObject({ status: 400, code: 'wrong_password', detail: '目前密碼錯誤' })
    })

    it('新密碼不合格 → 422 weak_password', async () => {
      await expect(
        authMock.changePassword({ current_password: DEMO_PASSWORD, new_password: 'short1' }),
      ).rejects.toMatchObject({ status: 422, code: 'weak_password' })
    })

    it('成功後舊密碼登入失敗、新密碼可登入', async () => {
      await authMock.changePassword({ current_password: DEMO_PASSWORD, new_password: NEW_PASSWORD })
      await expect(authMock.login({ login: 'demo', password: DEMO_PASSWORD })).rejects.toMatchObject({
        code: 'invalid_credentials',
      })
      const out = await authMock.login({ login: 'demo', password: NEW_PASSWORD })
      expect(out.user.id).toBe(DEMO_USER_ID)
      expect(getToken()).toBe(`mock:${DEMO_USER_ID}`)
    })
  })

  describe('deleteAccount', () => {
    it('確認字串不符 → 422 confirm_mismatch，資料不變', async () => {
      await expect(authMock.deleteAccount('wrong')).rejects.toMatchObject({ status: 422, code: 'confirm_mismatch' })
      await expect(authMock.fetchMe()).resolves.toMatchObject({ id: DEMO_USER_ID })
    })

    it('成功後使用者與其資料消失，無法再登入', async () => {
      await authMock.deleteAccount('demo')
      const db = getDb()
      expect(db.users.some((u) => u.id === DEMO_USER_ID)).toBe(false)
      expect(db.community_members.some((m) => m.user_id === DEMO_USER_ID)).toBe(false)
      expect(db.communities.some((c) => c.creator_id === DEMO_USER_ID)).toBe(false)
      expect(db.events.some((e) => e.host_id === DEMO_USER_ID)).toBe(false)
      await expect(authMock.login({ login: 'demo', password: DEMO_PASSWORD })).rejects.toMatchObject({
        code: 'invalid_credentials',
      })
    })

    it('他人社群中我主辦的活動、建立的目標轉給該社群擁有者；個人活動隨帳號刪除', async () => {
      const db = getDb()
      const other = db.communities.find((c) => c.creator_id !== DEMO_USER_ID)!
      const ev = db.events.find((e) => e.community_id === other.id)!
      const goal = db.community_goals.find((g) => g.community_id === other.id)!
      ev.host_id = DEMO_USER_ID
      goal.created_by = DEMO_USER_ID
      const solo = db.events.find((e) => e.community_id === null)!
      solo.host_id = DEMO_USER_ID
      await authMock.deleteAccount('demo')
      expect(db.events.find((e) => e.id === ev.id)?.host_id).toBe(other.creator_id)
      expect(db.community_goals.find((g) => g.id === goal.id)?.created_by).toBe(other.creator_id)
      expect(db.events.some((e) => e.id === solo.id)).toBe(false)
    })

    it('接手者排除停用成員', async () => {
      const db = getDb()
      const mine = db.communities.find((c) => db.community_members.filter((m) => m.community_id === c.id && m.user_id !== DEMO_USER_ID).length >= 3)!
      mine.creator_id = DEMO_USER_ID
      const candidates = db.community_members
        .filter((m) => m.community_id === mine.id && m.user_id !== DEMO_USER_ID)
        .sort((a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.joined_at.localeCompare(b.joined_at) || a.id - b.id)
      expect(candidates.length).toBeGreaterThan(1)
      db.users.find((u) => u.id === candidates[0].user_id)!.is_active = false
      await authMock.deleteAccount('demo')
      expect(db.communities.find((c) => c.id === mine.id)?.creator_id).toBe(candidates[1].user_id)
    })
  })
})
