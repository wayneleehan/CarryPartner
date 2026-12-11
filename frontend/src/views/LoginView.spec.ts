import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as authApi from '@/api/auth'
import { ApiError } from '@/api/errors'
import * as session from '@/api/supabase/session'
import LoginView from './LoginView.vue'

vi.mock('@/api/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  fetchMe: vi.fn(),
  changePassword: vi.fn(),
}))

vi.mock('@/api/supabase/session', async (importActual) => ({
  ...(await importActual<typeof import('@/api/supabase/session')>()),
  signInWithGoogle: vi.fn(),
  devSignInWithPassword: vi.fn(),
  consumeAuthError: vi.fn(() => null),
}))

const page = { render: () => null }

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', component: LoginView },
      { path: '/register', component: page },
      { path: '/forgot-password', component: page },
      { path: '/match', component: page },
      { path: '/people', component: page },
    ],
  })
}

async function mountAt(url: string) {
  const router = makeRouter()
  await router.push(url)
  await router.isReady()
  const wrapper = mount(LoginView, { global: { plugins: [createPinia(), router] } })
  return { wrapper, router }
}

describe('LoginView', () => {
  beforeEach(() => {
    vi.mocked(authApi.login).mockReset()
  })

  it('shows field errors and does not call the API when submitted empty', async () => {
    const { wrapper } = await mountAt('/login')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('請輸入帳號或 Email')
    expect(wrapper.text()).toContain('請輸入密碼')
    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('logs in with trimmed credentials and goes to the redirect target', async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      access_token: 't',
      token_type: 'bearer',
      user: { id: 1 } as never,
    })
    const { wrapper, router } = await mountAt('/login?redirect=/people')

    await wrapper.find('#login-login').setValue(' demo ')
    await wrapper.find('#login-password').setValue('demo1234')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(authApi.login).toHaveBeenCalledWith({ login: 'demo', password: 'demo1234' })
    expect(router.currentRoute.value.fullPath).toBe('/people')
  })

  it('ignores an off-site redirect and falls back to /match', async () => {
    vi.mocked(authApi.login).mockResolvedValue({
      access_token: 't',
      token_type: 'bearer',
      user: { id: 1 } as never,
    })
    const { wrapper, router } = await mountAt('/login?redirect=//evil.example')

    await wrapper.find('#login-login').setValue('demo')
    await wrapper.find('#login-password').setValue('demo1234')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe('/match')
  })

  it('shows the API error detail when credentials are wrong', async () => {
    vi.mocked(authApi.login).mockRejectedValue(
      new ApiError(401, 'invalid_credentials', '帳號或密碼錯誤'),
    )
    const { wrapper, router } = await mountAt('/login')

    await wrapper.find('#login-login').setValue('demo')
    await wrapper.find('#login-password').setValue('wrong')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('帳號或密碼錯誤')
    expect(router.currentRoute.value.fullPath).toBe('/login')
  })

  it('has no register or forgot-password links', async () => {
    const { wrapper } = await mountAt('/login')
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href'))
    expect(hrefs).not.toContain('/register')
    expect(hrefs).not.toContain('/forgot-password')
  })

  describe('supabase mode', () => {
    beforeEach(() => {
      vi.stubEnv('VITE_API_MODE', 'supabase')
      vi.mocked(session.signInWithGoogle).mockReset().mockResolvedValue()
      vi.mocked(session.devSignInWithPassword).mockReset()
      vi.mocked(session.consumeAuthError).mockReset().mockReturnValue(null)
    })
    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it('shows only the Google button: no password form, no register link', async () => {
      const { wrapper } = await mountAt('/login')
      expect(wrapper.text()).toContain('使用 Google 帳號登入')
      expect(wrapper.find('form').exists()).toBe(false)
      expect(wrapper.find('#login-password').exists()).toBe(false)
      expect(wrapper.findAll('a').some((a) => a.attributes('href') === '/register')).toBe(false)
      expect(wrapper.text()).not.toContain('Demo 帳號')
    })

    it('starts Google sign-in with the in-site redirect', async () => {
      const { wrapper } = await mountAt('/login?redirect=/people')
      await wrapper.find('button.google-btn').trigger('click')
      expect(session.signInWithGoogle).toHaveBeenCalledWith('/people')
    })

    it('does not forward an off-site redirect', async () => {
      const { wrapper } = await mountAt('/login?redirect=//evil.example')
      await wrapper.find('button.google-btn').trigger('click')
      expect(session.signInWithGoogle).toHaveBeenCalledWith('/match')
    })

    it('does not forward a /\\ redirect', async () => {
      const { wrapper } = await mountAt('/login?redirect=' + encodeURIComponent('/\\evil.example'))
      await wrapper.find('button.google-btn').trigger('click')
      expect(session.signInWithGoogle).toHaveBeenCalledWith('/match')
    })

    it('shows the rejection message left by a failed OAuth round trip', async () => {
      vi.mocked(session.consumeAuthError).mockReturnValue('此帳號無法登入')
      const { wrapper } = await mountAt('/login')
      expect(wrapper.find('[role="alert"]').text()).toContain('此帳號無法登入')
    })

    it('shows the ApiError detail when starting Google sign-in fails', async () => {
      vi.mocked(session.signInWithGoogle).mockRejectedValue(new ApiError(0, 'config_error', '尚未設定 Supabase 連線'))
      const { wrapper } = await mountAt('/login')
      await wrapper.find('button.google-btn').trigger('click')
      await flushPromises()
      expect(wrapper.find('[role="alert"]').text()).toContain('尚未設定 Supabase 連線')
    })

    it('hides the dev password form unless VITE_DEV_PASSWORD_LOGIN=true in a DEV build', async () => {
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', false)
      expect((await mountAt('/login')).wrapper.find('form').exists()).toBe(false)
      vi.stubEnv('DEV', true)
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'false')
      expect((await mountAt('/login')).wrapper.find('form').exists()).toBe(false)
    })

    it('shows the dev form next to the Google button in a DEV build and signs in with it', async () => {
      vi.stubEnv('VITE_DEV_PASSWORD_LOGIN', 'true')
      vi.stubEnv('DEV', true)
      vi.mocked(session.devSignInWithPassword).mockResolvedValue()
      vi.mocked(authApi.fetchMe).mockResolvedValue({ id: 1 } as never)
      const { wrapper, router } = await mountAt('/login?redirect=/people')
      expect(wrapper.find('button.google-btn').exists()).toBe(true)

      await wrapper.find('#login-login').setValue(' alice@g.nccu.edu.tw ')
      await wrapper.find('#login-password').setValue('demo1234')
      await wrapper.find('form').trigger('submit')
      await flushPromises()

      expect(session.devSignInWithPassword).toHaveBeenCalledWith('alice@g.nccu.edu.tw', 'demo1234')
      expect(authApi.login).not.toHaveBeenCalled()
      expect(router.currentRoute.value.fullPath).toBe('/people')
    })
  })
})
