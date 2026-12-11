import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setToken } from '@/api/token'
import { calendarMock } from './calendar'
import { mockToken } from '../context'
import { E, U } from '../ids'
import { useMockSession } from '../testing'

// 固定「現在」為 2026-12-10 10:00（台北），讓 D+N 相對日期可預期。
const NOW = new Date('2026-12-10T10:00:00+08:00')
const D3 = '2026-12-13'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  useMockSession()
})

afterEach(() => {
  vi.useRealTimers()
})

async function expectApiError(p: Promise<unknown>, status: number, code: string): Promise<void> {
  await expect(p).rejects.toMatchObject({ status, code })
}

async function demoEntryWithPartner(partnerId: number) {
  const items = await calendarMock.getCalendar({ start: D3, end: D3 })
  return items.find((i) => i.source === 'entry' && i.partner?.id === partnerId)!
}

describe('getCalendar', () => {
  it('未來兩週含 E1、E2 與 C3，且 C3 與 E1、E2 彼此重疊', async () => {
    const items = await calendarMock.getCalendar({ start: '2026-12-10', end: '2026-12-23' })
    const e1 = items.find((i) => i.source === 'event' && i.id === E.pyWorkshop)
    const e2 = items.find((i) => i.source === 'event' && i.id === E.jpCafe)
    const c3 = items.find((i) => i.source === 'entry' && i.partner?.id === U.yuki)
    expect(e1).toBeDefined()
    expect(e2).toBeDefined()
    expect(c3).toBeDefined()
    expect(c3!.start_at < e1!.end_at && e1!.start_at < c3!.end_at).toBe(true)
    expect(c3!.start_at < e2!.end_at && e2!.start_at < c3!.end_at).toBe(true)
  })

  it('依 start_at 由舊到新排序，且不含未報名的活動', async () => {
    const items = await calendarMock.getCalendar({ start: '2026-12-10', end: '2026-12-23' })
    const starts = items.map((i) => i.start_at)
    expect([...starts].sort()).toEqual(starts)
    // E3 demo 未報名（不是主辦）→ 不在行事曆
    expect(items.find((i) => i.source === 'event' && i.id === E.badmintonDoubles)).toBeUndefined()
  })

  it('範圍 70 天 → 422 invalid_range', async () => {
    await expectApiError(calendarMock.getCalendar({ start: '2026-12-10', end: '2027-02-17' }), 422, 'invalid_range')
  })

  it('範圍恰好 62 天（含頭含尾）可查詢', async () => {
    await expect(calendarMock.getCalendar({ start: '2026-12-10', end: '2027-02-09' })).resolves.toBeDefined()
    await expectApiError(calendarMock.getCalendar({ start: '2026-12-10', end: '2027-02-10' }), 422, 'invalid_range')
  })

  it('end 早於 start → 422 invalid_range', async () => {
    await expectApiError(calendarMock.getCalendar({ start: '2026-12-13', end: '2026-12-10' }), 422, 'invalid_range')
  })

  it('跨範圍項目：從項目中間開始的查詢仍會含該項目', async () => {
    await calendarMock.createCalendarEntry({
      title: '跨夜讀書',
      kind: 'study',
      start_at: '2026-12-20T22:00:00',
      end_at: '2026-12-21T02:00:00',
    })
    const items = await calendarMock.getCalendar({ start: '2026-12-21', end: '2026-12-21' })
    expect(items.some((i) => i.source === 'entry' && i.title === '跨夜讀書')).toBe(true)
  })
})

describe('checkConflicts', () => {
  it('與 E1 重疊的時段回傳 E1', async () => {
    const items = await calendarMock.checkConflicts({
      start_at: `${D3}T19:30:00`,
      end_at: `${D3}T19:50:00`,
    })
    expect(items.some((i) => i.source === 'event' && i.id === E.pyWorkshop)).toBe(true)
  })

  it('exclude_event_id 可排除該活動', async () => {
    const items = await calendarMock.checkConflicts({
      start_at: `${D3}T19:30:00`,
      end_at: `${D3}T19:50:00`,
      exclude_event_id: E.pyWorkshop,
    })
    expect(items.some((i) => i.source === 'event' && i.id === E.pyWorkshop)).toBe(false)
  })

  it('首尾相接不算衝突', async () => {
    // E1 為 19:00–21:00；20:00 前一刻結束的時段不應與之衝突
    const items = await calendarMock.checkConflicts({
      start_at: `${D3}T17:00:00`,
      end_at: `${D3}T19:00:00`,
    })
    expect(items.some((i) => i.source === 'event' && i.id === E.pyWorkshop)).toBe(false)
  })

  it('end ≤ start → 422 invalid_time_range', async () => {
    await expectApiError(
      calendarMock.checkConflicts({ start_at: `${D3}T20:00:00`, end_at: `${D3}T19:00:00` }),
      422,
      'invalid_time_range',
    )
  })
})

describe('calendar entries', () => {
  it('新增與 E1 重疊的 entry → conflicts 含 E1', async () => {
    const out = await calendarMock.createCalendarEntry({
      title: '臨時讀書',
      kind: 'study',
      start_at: `${D3}T19:10:00`,
      end_at: `${D3}T19:40:00`,
    })
    expect(out.entry.source).toBe('entry')
    expect(out.entry.title).toBe('臨時讀書')
    expect(out.conflicts.some((i) => i.source === 'event' && i.id === E.pyWorkshop)).toBe(true)
    expect(out.conflicts.some((i) => i.source === 'entry' && i.id === out.entry.id)).toBe(false)
  })

  it('新增 entry 的 conflicts 依 start_at 舊→新排序', async () => {
    const out = await calendarMock.createCalendarEntry({
      title: '長時段',
      kind: 'other',
      start_at: `${D3}T18:00:00`,
      end_at: `${D3}T23:00:00`,
    })
    const starts = out.conflicts.map((i) => i.start_at)
    expect(starts.length).toBeGreaterThan(1)
    expect([...starts].sort()).toEqual(starts)
  })

  it('partner 未連結 → 403 not_connected', async () => {
    await expectApiError(
      calendarMock.createCalendarEntry({
        title: '交流',
        kind: 'exchange',
        start_at: `${D3}T10:00:00`,
        end_at: `${D3}T11:00:00`,
        partner_id: U.boyu,
      }),
      403,
      'not_connected',
    )
  })

  it('partner 已連結（Yuki）可建立', async () => {
    const out = await calendarMock.createCalendarEntry({
      title: '和 Yuki 交流',
      kind: 'exchange',
      start_at: `${D3}T10:00:00`,
      end_at: `${D3}T11:00:00`,
      partner_id: U.yuki,
    })
    expect(out.entry.partner?.id).toBe(U.yuki)
  })

  it('end ≤ start → 422 invalid_time_range', async () => {
    await expectApiError(
      calendarMock.createCalendarEntry({
        title: '錯誤時間',
        kind: 'other',
        start_at: `${D3}T11:00:00`,
        end_at: `${D3}T10:00:00`,
      }),
      422,
      'invalid_time_range',
    )
  })

  it('更新 C3 時間到 E1 上 → conflicts 含 E1 且不含自己', async () => {
    const c3 = await demoEntryWithPartner(U.yuki)
    const out = await calendarMock.updateCalendarEntry(c3.id, {
      start_at: `${D3}T19:30:00`,
      end_at: `${D3}T20:30:00`,
    })
    expect(out.entry.id).toBe(c3.id)
    expect(out.conflicts.some((i) => i.source === 'event' && i.id === E.pyWorkshop)).toBe(true)
    expect(out.conflicts.some((i) => i.source === 'entry' && i.id === c3.id)).toBe(false)
  })

  it('更新時 end ≤ start → 422 invalid_time_range', async () => {
    const c3 = await demoEntryWithPartner(U.yuki)
    await expectApiError(
      calendarMock.updateCalendarEntry(c3.id, { end_at: `${D3}T08:00:00` }),
      422,
      'invalid_time_range',
    )
  })

  it('更新不存在或他人的行程 → 404', async () => {
    await expectApiError(calendarMock.updateCalendarEntry(999999, { title: 'x' }), 404, 'not_found')
    const c3 = await demoEntryWithPartner(U.yuki)
    setToken(mockToken(U.yuki))
    await expectApiError(calendarMock.updateCalendarEntry(c3.id, { title: 'x' }), 404, 'not_found')
  })

  it('刪除自己的行程後從行事曆消失；重複刪除 → 404', async () => {
    const c3 = await demoEntryWithPartner(U.yuki)
    await calendarMock.deleteCalendarEntry(c3.id)
    const items = await calendarMock.getCalendar({ start: D3, end: D3 })
    expect(items.some((i) => i.source === 'entry' && i.id === c3.id)).toBe(false)
    await expectApiError(calendarMock.deleteCalendarEntry(c3.id), 404, 'not_found')
  })

  it('刪除他人的行程 → 404', async () => {
    const c3 = await demoEntryWithPartner(U.yuki)
    setToken(mockToken(U.yuki))
    await expectApiError(calendarMock.deleteCalendarEntry(c3.id), 404, 'not_found')
  })
})

describe('exchanges', () => {
  it('demo 交流紀錄 3 筆（新→舊），X3 由 Mia 記錄、recorded_by_me 為 false', async () => {
    const list = await calendarMock.listExchanges()
    expect(list).toHaveLength(3)
    const happened = list.map((x) => x.happened_at)
    expect([...happened].sort().reverse()).toEqual(happened)
    const x3 = list.find((x) => x.partner?.id === U.mia)!
    expect(x3.recorded_by_me).toBe(false)
    expect(list.filter((x) => x.recorded_by_me)).toHaveLength(2)
  })

  it('建立交流紀錄：recorded_by_me 為 true，關聯 E1（demo 已報名）', async () => {
    const rec = await calendarMock.createExchange({
      title: '經濟學讀書會',
      happened_at: '2026-12-08T19:00:00',
      note: '一起複習',
      partner_id: U.yuki,
      event_id: E.pyWorkshop,
    })
    expect(rec.recorded_by_me).toBe(true)
    expect(rec.partner?.id).toBe(U.yuki)
    expect(rec.event?.id).toBe(E.pyWorkshop)
    expect(await calendarMock.listExchanges()).toHaveLength(4)
  })

  it('happened_at 晚於現在 → 422 future_time', async () => {
    await expectApiError(
      calendarMock.createExchange({ title: '未來', happened_at: '2026-12-11T10:00:00' }),
      422,
      'future_time',
    )
  })

  it('partner 未連結 → 403 not_connected', async () => {
    await expectApiError(
      calendarMock.createExchange({ title: '交流', happened_at: '2026-12-08T10:00:00', partner_id: U.boyu }),
      403,
      'not_connected',
    )
  })

  it('event_id 指向 demo 未參加的活動 → 403 not_participant', async () => {
    await expectApiError(
      calendarMock.createExchange({
        title: '羽球',
        happened_at: '2026-12-08T10:00:00',
        event_id: E.badmintonDoubles,
      }),
      403,
      'not_participant',
    )
  })

  it('event_id 不存在 → 404 event_not_found', async () => {
    await expectApiError(
      calendarMock.createExchange({ title: '不存在', happened_at: '2026-12-08T10:00:00', event_id: 999999 }),
      404,
      'event_not_found',
    )
  })

  it('刪除自己記錄的交流紀錄；刪除他人記錄（X3）→ 404', async () => {
    const list = await calendarMock.listExchanges()
    const mine = list.find((x) => x.recorded_by_me)!
    await calendarMock.deleteExchange(mine.id)
    expect(await calendarMock.listExchanges()).toHaveLength(2)
    const x3 = (await calendarMock.listExchanges()).find((x) => !x.recorded_by_me)!
    await expectApiError(calendarMock.deleteExchange(x3.id), 404, 'not_found')
  })
})

describe('getCounters', () => {
  it('demo 計數與 seed 一致：未讀 3、待回覆邀請 2、社群邀請 1、待審核申請 1', async () => {
    const c = await calendarMock.getCounters()
    expect(c).toEqual({
      unread_messages: 3,
      pending_invitations: 2,
      pending_community_invites: 1,
      pending_join_requests: 1,
    })
  })
})
