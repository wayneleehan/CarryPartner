// Supabase client 單例（backend plan §1.2）。lazy 建立：mock build 缺少 env 也不會在載入時崩潰。
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../errors'

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient {
  if (client) return client
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new ApiError(0, 'config_error', '尚未設定 Supabase 連線')
  client = createClient(url, key, {
    auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true, storageKey: 'cp_sb_session' },
  })
  return client
}

export function setSupabaseForTests(c: SupabaseClient | null): void {
  client = c
}
