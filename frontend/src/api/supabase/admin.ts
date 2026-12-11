// 檢舉管理（管理員）：每個方法一支 RPC，DTO 由 SQL 直接組好。
import type { AdminApi } from '../contracts'
import type { AdminReport, Page } from '../types'
import { callRpc } from './rpc'

export const adminSupabase: AdminApi = {
  listReports: (q = {}) =>
    callRpc<Page<AdminReport>>('api_admin_list_reports', {
      p_status: q.status ?? 'open',
      p_page: q.page ?? 1,
      p_size: q.page_size ?? 20,
    }),
  resolveReport: (id, b) =>
    callRpc<AdminReport>('api_admin_resolve_report', { p_report_id: id, p_action: b.action, p_note: b.note ?? '' }),
  async setUserActive(userId, active) {
    await callRpc<void>('api_admin_set_user_active', { p_user_id: userId, p_active: active })
  },
}
