// 圖片直傳 Storage（backend plan §1.6）。
import type { UploadsApi } from '../contracts'
import { ApiError } from '../errors'
import { notifyUnauthorized } from '../token'
import { getSupabase } from './client'

const BUCKET = 'images'
const MAX_BYTES = 2 * 1024 * 1024
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const invalidImage = () => new ApiError(422, 'invalid_image', '僅支援 JPG／PNG／WebP，且不超過 2MB')

export const uploadsSupabase: UploadsApi = {
  async uploadImage(file) {
    const ext = EXT[file.type]
    if (!ext || file.size > MAX_BYTES) throw invalidImage()

    const supabase = getSupabase()
    const { data } = await supabase.auth.getSession()
    const uid = data.session?.user.id
    if (!uid) {
      notifyUnauthorized()
      throw new ApiError(401, 'unauthorized', '請先登入')
    }

    const path = `${uid}/${crypto.randomUUID()}.${ext}`
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })
    if (error) {
      const code = Number((error as { statusCode?: string | number }).statusCode)
      if (code === 413 || code === 415) throw invalidImage()
      console.debug('[supabase storage]', error.message)
      throw new ApiError(500, 'error', '發生錯誤，請稍後再試')
    }
    return { url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }
  },
}
