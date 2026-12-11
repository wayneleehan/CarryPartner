import type { UploadsApi } from './contracts'
import { pickImpl } from './mode'
import { uploadsHttp } from './http/uploads'
import { uploadsMock } from './mock/handlers/uploads'
import { uploadsSupabase } from './supabase/uploads'

const impl: UploadsApi = pickImpl({ mock: uploadsMock, http: uploadsHttp, supabase: uploadsSupabase })
export const {
  uploadImage,
} = impl
