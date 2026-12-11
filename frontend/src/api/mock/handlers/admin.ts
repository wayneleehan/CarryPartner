// 檢舉管理（管理員）。對照 supabase/migrations/20261211001100_admin_reports.sql。
import type { AdminApi } from '@/api/contracts'
import type { AdminReport, AdminReportFilter } from '@/api/types'
import { nowStr } from '../clock'
import { getDb } from '../db'
import { requireMe } from '../context'
import { isMockAdmin } from '../admins'
import { fail, paginate, read, write } from '../respond'
import type { MockDb, ReportRow } from '../schema'
import { userSummary } from '../serializers/base'

const FILTERS: Record<AdminReportFilter, readonly ReportRow['status'][]> = {
  open: ['open'],
  dismissed: ['dismissed'],
  actioned: ['actioned'],
  resolved: ['dismissed', 'actioned'],
}

/** 登入且是管理員；否則 403 `forbidden`。 */
function requireAdmin(): number {
  const me = requireMe()
  if (!isMockAdmin(me)) fail(403, 'forbidden', '需要管理員權限')
  return me.id
}

function adminReport(db: MockDb, r: ReportRow): AdminReport {
  const target = db.users.find((u) => u.id === r.target_user_id)
  return {
    id: r.id,
    status: r.status,
    reason: r.reason,
    detail: r.detail,
    created_at: r.created_at,
    reporter: userSummary(db, r.reporter_id),
    target: userSummary(db, r.target_user_id),
    target_is_active: target?.is_active ?? false,
    target_report_count: db.reports.filter((x) => x.target_user_id === r.target_user_id).length,
    resolved_at: r.resolved_at,
    resolution_note: r.resolution_note,
  }
}

export const adminMock: AdminApi = {
  listReports: (q = {}) =>
    read(() => {
      requireAdmin()
      const db = getDb()
      const statuses = FILTERS[q.status ?? 'open']
      if (!statuses) fail(422, 'validation_error', '輸入資料格式錯誤')
      const rows = db.reports.filter((r) => statuses.includes(r.status)).sort((a, b) => b.id - a.id)
      const page = paginate(rows, q.page ?? 1, q.page_size ?? 20)
      return { ...page, items: page.items.map((r) => adminReport(db, r)) }
    }),

  resolveReport: (id, b) =>
    write(() => {
      const meId = requireAdmin()
      const db = getDb()
      const note = (b.note ?? '').trim()
      if (!['dismiss', 'suspend'].includes(b.action) || note.length > 500) {
        fail(422, 'validation_error', '輸入資料格式錯誤')
      }
      const r = db.reports.find((x) => x.id === id)
      if (!r) fail(404, 'report_not_found', '找不到這筆檢舉')
      if (r.status !== 'open') fail(409, 'report_already_resolved', '這筆檢舉已處理')
      if (b.action === 'suspend') {
        if (r.target_user_id === meId) fail(400, 'cannot_suspend_self', '不能停用自己')
        const target = db.users.find((u) => u.id === r.target_user_id)
        if (target && isMockAdmin(target)) fail(403, 'forbidden', '不能停用管理員')
        if (target) target.is_active = false
      }
      r.status = b.action === 'dismiss' ? 'dismissed' : 'actioned'
      r.resolved_at = nowStr()
      r.resolved_by = meId
      r.resolution_note = note
      return adminReport(db, r)
    }),

  setUserActive: (userId, active) =>
    write(() => {
      const meId = requireAdmin()
      if (typeof active !== 'boolean') fail(422, 'validation_error', '輸入資料格式錯誤')
      if (userId === meId && !active) fail(400, 'cannot_suspend_self', '不能停用自己')
      const u = getDb().users.find((x) => x.id === userId)
      if (!u) fail(404, 'user_not_found', '找不到使用者')
      if (!active && isMockAdmin(u)) fail(403, 'forbidden', '不能停用管理員')
      u.is_active = active
    }),
}
