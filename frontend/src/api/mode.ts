// 唯一的 mock／http／supabase 切換點（spec §2.4、§12.9.1；backend plan §1.2）。
// VITE_API_MODE 為 mock｜http｜supabase；未設定（或空字串）時沿用舊規則：
// 只有字串 VITE_USE_MOCK==='false' 會是 http，其餘是 mock。其他值一律視為 mock。
export type ApiMode = 'mock' | 'http' | 'supabase'

export function apiMode(): ApiMode {
  const raw = import.meta.env.VITE_API_MODE
  if (raw === undefined || raw === '') return import.meta.env.VITE_USE_MOCK === 'false' ? 'http' : 'mock'
  return raw === 'http' || raw === 'supabase' ? raw : 'mock'
}

export function pickImpl<T>(impls: Record<ApiMode, T>): T {
  return impls[apiMode()]
}

export function isMockMode(): boolean {
  return apiMode() === 'mock'
}
