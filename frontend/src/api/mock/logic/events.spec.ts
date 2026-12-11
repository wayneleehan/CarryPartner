import { describe, expect, it } from 'vitest'
import { eventDerived, rsvpError, type EventDerivedInput } from './events'

const NOW = '2026-12-10T09:00:00'

function ev(over: Partial<EventDerivedInput> = {}): EventDerivedInput {
  return {
    capacity: null,
    going_count: 0,
    status: 'active',
    start_at: '2026-12-12T18:00:00',
    rsvp_deadline: null,
    ...over,
  }
}

describe('eventDerived（§7.11）', () => {
  it('capacity 為 null：remaining 為 null、is_full 為 false', () => {
    const d = eventDerived(ev({ capacity: null, going_count: 50 }), NOW)
    expect(d.remaining).toBeNull()
    expect(d.is_full).toBe(false)
  })

  it('remaining＝capacity − going_count', () => {
    expect(eventDerived(ev({ capacity: 5, going_count: 2 }), NOW).remaining).toBe(3)
  })

  it('going_count 等於 capacity 即額滿（remaining 為 0）', () => {
    const d = eventDerived(ev({ capacity: 4, going_count: 4 }), NOW)
    expect(d.remaining).toBe(0)
    expect(d.is_full).toBe(true)
  })

  it('going_count 比 capacity 還少 1 不算額滿', () => {
    expect(eventDerived(ev({ capacity: 4, going_count: 3 }), NOW).is_full).toBe(false)
  })

  it('rsvp_open：active、尚未開始、無截止時間為 true', () => {
    expect(eventDerived(ev(), NOW).rsvp_open).toBe(true)
  })

  it('rsvp_open：cancelled 活動為 false', () => {
    expect(eventDerived(ev({ status: 'cancelled' }), NOW).rsvp_open).toBe(false)
  })

  it('rsvp_open：now 等於 start_at 時為 false（必須嚴格早於開始）', () => {
    expect(eventDerived(ev({ start_at: NOW }), NOW).rsvp_open).toBe(false)
  })

  it('rsvp_open：now 已超過 start_at 為 false', () => {
    expect(eventDerived(ev({ start_at: '2026-12-09T20:00:00' }), NOW).rsvp_open).toBe(false)
  })

  it('rsvp_open：now 等於 rsvp_deadline 仍為 true（截止時刻含當下）', () => {
    expect(eventDerived(ev({ rsvp_deadline: NOW }), NOW).rsvp_open).toBe(true)
  })

  it('rsvp_open：now 晚於 rsvp_deadline 為 false（即使活動尚未開始）', () => {
    expect(eventDerived(ev({ rsvp_deadline: '2026-12-10T08:59:59' }), NOW).rsvp_open).toBe(false)
  })

  it('rsvp_open：跨日截止（deadline 在隔天凌晨）正確比較', () => {
    const d = eventDerived(
      ev({ start_at: '2026-12-11T20:00:00', rsvp_deadline: '2026-12-11T00:00:00' }),
      '2026-12-10T23:59:59',
    )
    expect(d.rsvp_open).toBe(true)
    expect(eventDerived(ev({ start_at: '2026-12-11T20:00:00', rsvp_deadline: '2026-12-11T00:00:00' }), '2026-12-11T00:00:01').rsvp_open).toBe(false)
  })
})

describe('rsvpError（§7.11）', () => {
  const full = eventDerived(ev({ capacity: 2, going_count: 2 }), NOW) // 額滿但仍開放（rsvp_open=true）
  const notFull = eventDerived(ev({ capacity: 2, going_count: 1 }), NOW)
  const closed = eventDerived(ev({ rsvp_deadline: '2026-12-10T08:00:00' }), NOW)

  it('一般成員未額滿時報名 going 允許（回傳 null）', () => {
    expect(rsvpError({ derived: notFull, currentStatus: null, newStatus: 'going', isHost: false })).toBeNull()
  })

  it('額滿時第三人 going → event_full，detail 為「活動已額滿」', () => {
    expect(rsvpError({ derived: full, currentStatus: null, newStatus: 'going', isHost: false })).toEqual({
      status: 409,
      code: 'event_full',
      detail: '活動已額滿',
    })
  })

  it('額滿時 maybe 仍允許（maybe 不受人數上限限制）', () => {
    expect(rsvpError({ derived: full, currentStatus: null, newStatus: 'maybe', isHost: false })).toBeNull()
  })

  it('額滿時我已經是 going，再送 going 不算 event_full', () => {
    expect(rsvpError({ derived: full, currentStatus: 'going', newStatus: 'going', isHost: false })).toBeNull()
  })

  it('額滿時 maybe 改成 going → event_full', () => {
    expect(rsvpError({ derived: full, currentStatus: 'maybe', newStatus: 'going', isHost: false })?.code).toBe('event_full')
  })

  it('額滿時 not_going 也不會觸發 event_full', () => {
    expect(rsvpError({ derived: full, currentStatus: null, newStatus: 'not_going', isHost: false })).toBeNull()
  })

  it('截止後 PUT → rsvp_closed（detail 為「報名已截止」，409）', () => {
    expect(rsvpError({ derived: closed, currentStatus: null, newStatus: 'going', isHost: false })).toEqual({
      status: 409,
      code: 'rsvp_closed',
      detail: '報名已截止',
    })
  })

  it('截止後取消報名（newStatus null）→ rsvp_closed', () => {
    expect(rsvpError({ derived: closed, currentStatus: 'going', newStatus: null, isHost: false })?.code).toBe('rsvp_closed')
  })

  it('活動已取消（rsvp_open=false）→ rsvp_closed，優先於其他規則', () => {
    const cancelled = eventDerived(ev({ status: 'cancelled', capacity: 1, going_count: 1 }), NOW)
    expect(rsvpError({ derived: cancelled, currentStatus: null, newStatus: 'going', isHost: false })?.code).toBe('rsvp_closed')
  })

  it('截止與額滿同時成立時，回傳 rsvp_closed（先檢查截止）', () => {
    const both = eventDerived(ev({ capacity: 1, going_count: 1, rsvp_deadline: '2026-12-10T08:00:00' }), NOW)
    expect(rsvpError({ derived: both, currentStatus: null, newStatus: 'going', isHost: false })?.code).toBe('rsvp_closed')
  })

  it('主辦人改成 not_going → host_must_attend（400），detail 為「主辦人必須參加活動」', () => {
    expect(rsvpError({ derived: notFull, currentStatus: 'going', newStatus: 'not_going', isHost: true })).toEqual({
      status: 400,
      code: 'host_must_attend',
      detail: '主辦人必須參加活動',
    })
  })

  it('主辦人改成 maybe → host_must_attend（主辦人必須是 going）', () => {
    expect(rsvpError({ derived: notFull, currentStatus: 'going', newStatus: 'maybe', isHost: true })?.code).toBe('host_must_attend')
  })

  it('主辦人取消報名（DELETE，newStatus null）→ host_must_attend', () => {
    expect(rsvpError({ derived: notFull, currentStatus: 'going', newStatus: null, isHost: true })?.code).toBe('host_must_attend')
  })

  it('主辦人維持 going（重送 going）允許', () => {
    expect(rsvpError({ derived: full, currentStatus: 'going', newStatus: 'going', isHost: true })).toBeNull()
  })

  it('截止後主辦人取消 → rsvp_closed（截止規則先於主辦人規則）', () => {
    expect(rsvpError({ derived: closed, currentStatus: 'going', newStatus: null, isHost: true })?.code).toBe('rsvp_closed')
  })

  it('非主辦人取消報名允許（回傳 null）', () => {
    expect(rsvpError({ derived: notFull, currentStatus: 'going', newStatus: null, isHost: false })).toBeNull()
  })
})
