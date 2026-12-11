import type { AdminApi } from './contracts'
import { pickImpl } from './mode'
import { adminHttp } from './http/admin'
import { adminMock } from './mock/handlers/admin'
import { adminSupabase } from './supabase/admin'

const impl: AdminApi = pickImpl({ mock: adminMock, http: adminHttp, supabase: adminSupabase })
export const { listReports, resolveReport, setUserActive } = impl
