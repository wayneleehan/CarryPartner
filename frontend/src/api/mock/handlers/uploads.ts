// Mock 上傳 handler（spec §7.13、§12.9.6）：檢查型別與 2MB，回傳 data: URL。
import { ApiError } from '@/api/errors'
import type { UploadsApi } from '@/api/contracts'
import { requireMe } from '../context'
import { fail, read } from '../respond'

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_BYTES = 2 * 1024 * 1024
const INVALID_IMAGE_DETAIL = '僅支援 JPG／PNG／WebP，且不超過 2MB'

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new ApiError(422, 'invalid_image', INVALID_IMAGE_DETAIL))
    reader.readAsDataURL(file)
  })
}

export const uploadsMock: UploadsApi = {
  uploadImage: async (file) => {
    // §7.13 上傳需要登入；先檢查身分與檔案，再讀取內容。
    await read(() => {
      requireMe()
      if (!ALLOWED_TYPES.includes(file.type) || file.size > MAX_BYTES) {
        fail(422, 'invalid_image', INVALID_IMAGE_DETAIL)
      }
    })
    const url = await readAsDataUrl(file)
    return { url }
  },
}
