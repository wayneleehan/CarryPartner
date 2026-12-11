// JWT 存放與 401 處理（spec §6.3、§12.7）。localStorage key 固定為 cp_token。
const TOKEN_KEY = 'cp_token'

let unauthorizedHandler: (() => void) | null = null

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(t: string | null): void {
  if (t === null) localStorage.removeItem(TOKEN_KEY)
  else localStorage.setItem(TOKEN_KEY, t)
}

// auth store 在 setup 時註冊：清 token、導向登入頁。
export function setUnauthorizedHandler(fn: () => void): void {
  unauthorizedHandler = fn
}

export function notifyUnauthorized(): void {
  unauthorizedHandler?.()
}
