// 註冊表單的前端驗證規則（spec §6.1、§7.1）。純函式，不碰 API。
// 後端仍是最終檢查：409／422 的錯誤會由頁面顯示在對應欄位。

export const USERNAME_RE = /^[A-Za-z0-9_]{3,30}$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const NICKNAME_MAX = 30

export const USERNAME_MESSAGE = '帳號需為 3–30 字的英文字母、數字或底線'
export const PASSWORD_MESSAGE = '密碼需為 8–72 字，且同時包含英文字母與數字'

export function usernameError(value: string): string {
  if (!value) return '請輸入帳號'
  return USERNAME_RE.test(value) ? '' : USERNAME_MESSAGE
}

export function emailError(value: string): string {
  if (!value.trim()) return '請輸入 Email'
  return EMAIL_RE.test(value.trim()) ? '' : '請輸入有效的 Email'
}

export function nicknameError(value: string): string {
  const len = value.trim().length
  return len >= 1 && len <= NICKNAME_MAX ? '' : `請輸入 1–${NICKNAME_MAX} 字的暱稱`
}

// bcrypt 上限 72 bytes：以 UTF-8 位元組數計算
export function passwordError(value: string): string {
  if (!value) return '請輸入密碼'
  const bytes = new TextEncoder().encode(value).length
  if (value.length < 8 || bytes > 72) return PASSWORD_MESSAGE
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return PASSWORD_MESSAGE
  return ''
}

export function confirmError(password: string, confirm: string): string {
  if (!confirm) return '請再輸入一次密碼'
  return confirm === password ? '' : '兩次輸入的密碼不一致'
}
