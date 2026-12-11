import type { AuthApi } from '../contracts'
import { ApiError } from '../errors'
import type { Me } from '../types'
import { getSupabase } from './client'
import { callRpc } from './rpc'

const BUCKET = 'images'
const LIST_PAGE = 100
const MAX_LIST_PAGES = 10 // 每人上限 200 個物件，10 頁綽綽有餘

const notSupported = (): Promise<never> =>
  Promise.reject(new ApiError(400, 'not_supported', '請使用 Google 帳號登入'))

/** 以 offset 前進列出本人資料夾的所有檔案（有輪數上限，避免無限迴圈）；失敗回傳已取得的部分。 */
async function listOwnFiles(uid: string): Promise<string[]> {
  const paths: string[] = []
  try {
    const bucket = getSupabase().storage.from(BUCKET)
    for (let page = 0; page < MAX_LIST_PAGES; page++) {
      const { data: files, error } = await bucket.list(uid, { limit: LIST_PAGE, offset: page * LIST_PAGE })
      if (error || !files || files.length === 0) break
      for (const f of files) paths.push(`${uid}/${f.name}`)
      if (files.length < LIST_PAGE) break
    }
  } catch (e) {
    console.debug('[supabase storage]', e)
  }
  return paths
}

async function removeFiles(paths: string[]): Promise<void> {
  try {
    const bucket = getSupabase().storage.from(BUCKET)
    for (let i = 0; i < paths.length; i += LIST_PAGE) {
      const { error } = await bucket.remove(paths.slice(i, i + LIST_PAGE))
      if (error) console.debug('[supabase storage]', error.message)
    }
  } catch (e) {
    console.debug('[supabase storage]', e)
  }
}

export const authSupabase: AuthApi = {
  register: notSupported,
  login: notSupported,
  changePassword: notSupported,
  async fetchMe() {
    try {
      return await callRpc<Me>('api_fetch_me')
    } catch (e) {
      // 已通過 Google 驗證但沒有可用的 profile：清掉本機 session，避免重新整理後停在半登入狀態
      if (e instanceof ApiError && e.status === 401) {
        try {
          await getSupabase().auth.signOut({ scope: 'local' })
        } catch {
          // 清理失敗不影響原本的錯誤
        }
      }
      throw e
    }
  },
  async deleteAccount(confirm) {
    const supabase = getSupabase()
    const { data } = await supabase.auth.getSession()
    const uid = data.session?.user.id
    // RPC 之前只「列出」本人資料夾（唯讀；帳號刪除後 profile 沒了，list 會被 RLS 擋）。路徑規則同 uploads.ts：<auth uid>/<file>
    const files = uid ? await listOwnFiles(uid) : []
    const res = await callRpc<{ keep_paths?: string[] } | null>('api_delete_account', { p_confirm: confirm })
    // RPC 成功後，以尚未過期的 JWT 刪除本人資料夾中、不是轉交社群／活動仍引用的檔案；盡力而為，失敗只記錄
    if (uid && Array.isArray(res?.keep_paths)) {
      const keep = new Set(res.keep_paths)
      await removeFiles(files.filter((path) => !keep.has(path)))
    }
    try {
      await supabase.auth.signOut({ scope: 'local' })
    } catch {
      // auth.users 已刪，本機清理失敗不影響結果
    }
  },
  async logout() {
    await getSupabase().auth.signOut()
  },
}
