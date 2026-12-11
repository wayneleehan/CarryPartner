// 登入流程（backend plan §1.7）。這些函式在契約之外：契約方法只負責 RPC。
import { ApiError } from '../errors'
import { apiMode } from '../mode'
import { notifyUnauthorized, setToken } from '../token'
import { getSupabase } from './client'

const REDIRECT_KEY = 'cp.auth.redirect'
const ERROR_KEY = 'cp.auth.error'
const LOGIN_FAILED = '登入失敗，請再試一次'

// 只接受站內路徑：單一 / 開頭，且不是 // 或 /\（瀏覽器會當成協定相對網址）
export function isSafeRedirect(p: string | null): p is string {
  return p !== null && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/\\')
}

function takeUrlError(): void {
  const params = new URLSearchParams(location.search)
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''))
  const desc = params.get('error_description') ?? hash.get('error_description')
  if (desc === null) return
  sessionStorage.setItem(ERROR_KEY, desc)
  history.replaceState(null, '', location.pathname)
}

export async function initSupabaseSession(): Promise<void> {
  takeUrlError()
  try {
    const supabase = getSupabase()
    supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setToken(null)
        notifyUnauthorized()
      } else if (session) {
        setToken(session.access_token)
        if (event === 'TOKEN_REFRESHED') void supabase.realtime.setAuth(session.access_token)
      }
    })
    // getSession 會完成 PKCE code 交換
    const { data } = await supabase.auth.getSession()
    setToken(data.session?.access_token ?? null)
  } catch (e) {
    // 缺 env 等設定問題不能讓整個站台白屏；之後的 RPC 會各自回報 config_error
    console.debug('[supabase session]', e)
  }
}

export async function signInWithGoogle(redirect?: string): Promise<void> {
  sessionStorage.removeItem(REDIRECT_KEY) // 丟掉先前放棄的登入留下的舊值
  if (redirect !== undefined && isSafeRedirect(redirect)) sessionStorage.setItem(REDIRECT_KEY, redirect)
  const { error } = await getSupabase().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: location.origin + import.meta.env.BASE_URL,
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) throw new ApiError(500, 'error', '發生錯誤，請稍後再試')
}

export function devPasswordLoginEnabled(): boolean {
  return apiMode() === 'supabase' && import.meta.env.DEV && import.meta.env.VITE_DEV_PASSWORD_LOGIN === 'true'
}

export async function devSignInWithPassword(email: string, password: string): Promise<void> {
  if (!devPasswordLoginEnabled()) throw new ApiError(400, 'not_supported', '請使用 Google 帳號登入')
  const { data, error } = await getSupabase().auth.signInWithPassword({ email, password })
  if (error) throw new ApiError(401, 'invalid_credentials', '帳號或密碼錯誤')
  setToken(data.session?.access_token ?? null)
}

export function consumeAuthRedirect(): string | null {
  const value = sessionStorage.getItem(REDIRECT_KEY)
  sessionStorage.removeItem(REDIRECT_KEY)
  return isSafeRedirect(value) ? value : null
}

// 登入後的落點。LoginView 一定會存導回目標（預設 /match），所以「有儲存的目標」就代表剛完成 OAuth 回來
//（一般重新整理不會有）；目標是預設的 /match 且個人資料尚未完成時，改走 onboarding。
const DEFAULT_LANDING = '/match'
const ONBOARDING_PATH = '/me/profile/edit?onboarding=1'

export function postAuthTarget(target: string | null, me: { profile_completed: boolean } | null): string | null {
  if (target === DEFAULT_LANDING && me?.profile_completed === false) return ONBOARDING_PATH
  return target
}

// error_description 來自網址，任何人都能構造；只顯示白名單內的訊息，其餘一律顯示通用失敗訊息，絕不回顯網址文字
const PROVIDER_NOT_ALLOWED = '請使用 Google 帳號登入'

export function consumeAuthError(): string | null {
  const value = sessionStorage.getItem(ERROR_KEY)
  sessionStorage.removeItem(ERROR_KEY)
  if (value === null) return null
  return value === PROVIDER_NOT_ALLOWED || value.includes('provider_not_allowed') ? PROVIDER_NOT_ALLOWED : LOGIN_FAILED
}
