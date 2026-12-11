import { beforeEach, describe, expect, it, vi } from 'vitest'
import { adminSupabase } from './admin'
import { callRpc } from './rpc'

vi.mock('./rpc', () => ({ callRpc: vi.fn() }))

describe('adminSupabase', () => {
  beforeEach(() => {
    vi.mocked(callRpc).mockReset().mockResolvedValue(null)
  })

  it('listReports 預設 open／第 1 頁／20 筆', async () => {
    vi.mocked(callRpc).mockResolvedValue({ items: [], total: 0, page: 1, page_size: 20 })
    await adminSupabase.listReports()
    expect(callRpc).toHaveBeenCalledWith('api_admin_list_reports', { p_status: 'open', p_page: 1, p_size: 20 })
  })

  it('listReports 帶入 status／page／page_size', async () => {
    await adminSupabase.listReports({ status: 'resolved', page: 3, page_size: 5 })
    expect(callRpc).toHaveBeenCalledWith('api_admin_list_reports', { p_status: 'resolved', p_page: 3, p_size: 5 })
  })

  it('resolveReport → api_admin_resolve_report；note 預設空字串', async () => {
    vi.mocked(callRpc).mockResolvedValue({ id: 4, status: 'dismissed' })
    await expect(adminSupabase.resolveReport(4, { action: 'dismiss' })).resolves.toEqual({ id: 4, status: 'dismissed' })
    expect(callRpc).toHaveBeenCalledWith('api_admin_resolve_report', { p_report_id: 4, p_action: 'dismiss', p_note: '' })
    await adminSupabase.resolveReport(5, { action: 'suspend', note: '重複騷擾' })
    expect(callRpc).toHaveBeenLastCalledWith('api_admin_resolve_report', { p_report_id: 5, p_action: 'suspend', p_note: '重複騷擾' })
  })

  it('setUserActive → api_admin_set_user_active，回傳 undefined', async () => {
    await expect(adminSupabase.setUserActive(7, false)).resolves.toBeUndefined()
    expect(callRpc).toHaveBeenCalledWith('api_admin_set_user_active', { p_user_id: 7, p_active: false })
  })

  it('RPC 錯誤原樣丟出', async () => {
    vi.mocked(callRpc).mockRejectedValue(new Error('boom'))
    await expect(adminSupabase.listReports()).rejects.toThrow('boom')
  })
})
