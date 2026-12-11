import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getToken, setToken, setUnauthorizedHandler } from '../token'
import { setSupabaseForTests } from './client'
import {
  consumeAuthError,
  consumeAuthRedirect,
  devPasswordLoginEnabled,
  devSignInWithPassword,
  initSupabaseSession,
  postAuthTarget,
  signInWithGoogle,
} from './session'

type AuthCb = (event: string, session: { access_token: string } | null) => void

const getSession = vi.fn()
const signInWithOAuth = vi.fn()
const signInWithPassword = vi.fn()
const setAuth = vi.fn()
const onAuthStateChange = vi.fn()
const unauthorized = vi.fn()

function authCb(): AuthCb {
  return onAuthStateChange.mock.calls[0]![0] as AuthCb
}

describe('session', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    getSession.mockReset().mockResolvedValue({ data: { session: null } })
    signInWithOAuth.mockReset().mockResolvedValue({ data: {}, error: null })
    signInWithPassword.mockReset().mockResolvedValue({ data: {}, error: null })
    setAuth.mockReset()
    onAuthStateChange.mockReset().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
    unauthorized.mockReset()
    setUnauthorizedHandler(unauthorized)
    setSupabaseForTests({
      auth: { getSession, signInWithOAuth, signInWithPassword, onAuthStateChange },
      realtime: { setAuth },
    } as unknown as SupabaseClient)
  })
  afterEach(() => {
    setSupabaseForTests(null)
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    history.replaceState(null, '', '/')
  })

  describe('postAuthTarget', () => {
    const incomplete = { profile_completed: false }
    const complete = { profile_completed: true }

    it('預設落點 /match＋資料未完成 → 導向 onboarding', () => {
      expect(postAuthTarget('/match', incomplete)).toBe('/me/profile/edit?onboarding=1')
    })
    it('資料已完成 → 維持原本目標', () => {
      expect(postAuthTarget('/match', complete)).toBe('/match')
    })
    it('有明確的導回目標（非預設）→ 尊重該目標', () => {
      expect(postAuthTarget('/people', incomplete)).toBe('/people')
    })
    it('沒有儲存的導回目標（例如一般重新整理）→ 不導向任何地方', () => {
      expect(postAuthTarget(null, incomplete)).toBeNull()
    })
    it('me 尚未載入（例如網路錯誤）→ 維持原本目標', () => {
      expect(postAuthTarget('/match', null)).toBe('/match')
    })
  })

  describe('consumeAuthRedirect', () => {
    it.each(['/match', '/users/3?x=1#h'])('accepts the in-site path %s', (p) => {
      sessionStorage.setItem('cp.auth.redirect', p)
      expect(consumeAuthRedirect()).toBe(p)
    })

    it.each(['//evil.example', 'https://evil.example', '/\\evil.example', 'match', 'javascript:alert(1)', ''])(
      'rejects %s',
      (p) => {
        sessionStorage.setItem('cp.auth.redirect', p)
        expect(consumeAuthRedirect()).toBeNull()
      },
    )

    it('clears the value once consumed', () => {
      sessionStorage.setItem('cp.auth.redirect', '/match')
      consumeAuthRedirect()
      expect(consumeAuthRedirect()).toBeNull()
    })
  })

  describe('signInWithGoogle', () => {
    it('stores a valid redirect and starts the OAuth flow with an account chooser and no domain restriction', async () => {
      await signInWithGoogle('/people')
      expect(sessionStorage.getItem('cp.auth.redirect')).toBe('/people')
      expect(signInWithOAuth).toHaveBeenCalledWith({
        provider: 'google',
        options: {
          redirectTo: location.origin + import.meta.env.BASE_URL,
          queryParams: { prompt: 'select_account' },
        },
      })
    })

    it('drops a stale redirect left by an abandoned login', async () => {
      sessionStorage.setItem('cp.auth.redirect', '/old')
      await signInWithGoogle()
      expect(sessionStorage.getItem('cp.auth.redirect')).toBeNull()
    })

    it('does not store an off-site redirect', async () => {
      await signInWithGoogle('//evil.example')
      expect(sessionStorage.getItem('cp.auth.redirect')).toBeNull()
    })

    it('throws an ApiError when supabase refuses', async () => {
      signInWithOAuth.mockResolvedValue({ data: {}, error: { message: 'nope' } })
      await expect(signInWithGoogle()).rejects.toMatchObject({ name: 'ApiError' })
    })
  })

  describe('initSupabaseSession', () => {
    it('stores the access token of an existing session', async () => {
      getSession.mockResolvedValue({ data: { session: { access_token: 'abc' } } })
      await initSupabaseSession()
      expect(getToken()).toBe('abc')
    })

    it('clears a stale token when there is no session', async () => {
      setToken('stale')
      await initSupabaseSession()
      expect(getToken()).toBeNull()
    })

    it('TOKEN_REFRESHED updates the token and re-authorises realtime', async () => {
      await initSupabaseSession()
      authCb()('TOKEN_REFRESHED', { access_token: 'new' })
      expect(getToken()).toBe('new')
      expect(setAuth).toHaveBeenCalledWith('new')
    })

    it('SIGNED_OUT clears the token and notifies unauthorized', async () => {
      setToken('x')
      await initSupabaseSession()
      authCb()('SIGNED_OUT', null)
      expect(getToken()).toBeNull()
      expect(unauthorized).toHaveBeenCalledTimes(1)
    })

    it('SIGNED_IN stores the token without notifying', async () => {
      await initSupabaseSession()
      authCb()('SIGNED_IN', { access_token: 'in' })
      expect(getToken()).toBe('in')
      expect(unauthorized).not.toHaveBeenCalled()
    })

    it('keeps the error_description from the URL for the login page and cleans the URL', async () => {
      history.replaceState(null, '', `/?error=access_denied&error_description=${encodeURIComponent('登入被拒絕')}`)
      await initSupabaseSession()
      expect(sessionStorage.getItem('cp.auth.error')).toBe('登入被拒絕')
      expect(location.search).toBe('')
    })

    it('does not throw when the config is missing', async () => {
      vi.spyOn(console, 'debug').mockImplementation(() => {})
      setSupabaseForTests(null)
      vi.stubEnv('VITE_SUPABASE_URL', '')
      vi.stubEnv('VITE_SUPABASE_ANON_KEY', '')
      await expect(initSupabaseSession()).resolves.toBeUndefined()
    })
  })

  describe('consumeAuthError', () => {
    it('returns null when nothing was stored', () => {
      expect(consumeAuthError()).toBeNull()
    })

    it('shows the whitelisted provider_not_allowed message, once', () => {
      sessionStorage.setItem('cp.auth.error', '請使用 Google 帳號登入')
      expect(consumeAuthError()).toBe('請使用 Google 帳號登入')
      expect(consumeAuthError()).toBeNull()
    })

    it('maps the raw provider_not_allowed code to the whitelisted message', () => {
      sessionStorage.setItem('cp.auth.error', 'provider_not_allowed')
      expect(consumeAuthError()).toBe('請使用 Google 帳號登入')
    })

    it('maps a non-whitelisted description to the generic login-failed message', () => {
      sessionStorage.setItem('cp.auth.error', 'Database error saving new user')
      expect(consumeAuthError()).toBe('登入失敗，請再試一次')
    })

    it('never echoes arbitrary URL text, Chinese or not', () => {
      sessionStorage.setItem('cp.auth.error', '你的帳號已被盜用，請撥打 0900-000-000')
      expect(consumeAuthError()).toBe('登入失敗，請再試一次')
      sessionStorage.setItem('cp.auth.error', '<img src=x onerror=alert(1)>')
      expect(consumeAuthError()).toBe('登入失敗，請再試一次')
    })
  })

  describe('dev password login', () => {
    it('is enabled only in supabase mode, DEV build and VITE_DEV_PASSWORD_LOGIN=true', () => {
      vi.stubEnv('VITE_API_MODE', 'supabase')
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', true)
      expect(devPasswordLoginEnabled()).toBe(true)
      vi.stubEnv('DEV', false)
      expect(devPasswordLoginEnabled()).toBe(false)
      vi.stubEnv('DEV', true)
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'false')
      expect(devPasswordLoginEnabled()).toBe(false)
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('VITE_API_MODE', 'mock')
      expect(devPasswordLoginEnabled()).toBe(false)
    })

    it('devSignInWithPassword refuses outside a dev build', async () => {
      vi.stubEnv('VITE_API_MODE', 'supabase')
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', false)
      await expect(devSignInWithPassword('a@g.nccu.edu.tw', 'x')).rejects.toMatchObject({ code: 'not_supported' })
      expect(signInWithPassword).not.toHaveBeenCalled()
    })

    it('devSignInWithPassword signs in and stores the token', async () => {
      vi.stubEnv('VITE_API_MODE', 'supabase')
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', true)
      signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'dev' } }, error: null })
      await devSignInWithPassword('a@g.nccu.edu.tw', 'demo1234')
      expect(signInWithPassword).toHaveBeenCalledWith({ email: 'a@g.nccu.edu.tw', password: 'demo1234' })
      expect(getToken()).toBe('dev')
    })

    it('devSignInWithPassword maps a wrong password to 401', async () => {
      vi.stubEnv('VITE_API_MODE', 'supabase')
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', true)
      signInWithPassword.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
      await expect(devSignInWithPassword('a@g.nccu.edu.tw', 'bad')).rejects.toMatchObject({
        status: 401,
        detail: '帳號或密碼錯誤',
      })
    })
  })
})
