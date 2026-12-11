import type { UploadsApi } from '../contracts'
import { api } from '@/api/http'
import type { UploadOut } from '../types'

export const uploadsHttp: UploadsApi = {
  uploadImage: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api<UploadOut>('/api/uploads/image', { method: 'POST', form })
  },
}
