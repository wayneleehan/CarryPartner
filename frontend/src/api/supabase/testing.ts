// 只給 *.supabase.spec.ts 使用：以 seed 帳號（密碼 demo1234）登入本機 Supabase。
import { getSupabase } from './client'

export async function signInSeedUser(username: string): Promise<void> {
  const { error } = await getSupabase().auth.signInWithPassword({
    email: `${username}@example.test`,
    password: 'demo1234',
  })
  if (error) throw new Error(`seed 登入失敗（${username}）：${error.message}`)
}
