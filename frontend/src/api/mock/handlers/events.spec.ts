import { beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '@/api/errors'
import { useMockSession } from '../testing'
import { getDb } from '../db'
import { C, E, U } from '../ids'
import { eventsMock } from './events'

function expectApiError(err: unknown, status: number, code: string): void {
  expect(err).toBeInstanceOf(ApiError)
  expect((err as ApiError).status).toBe(status)
  expect((err as ApiError).code).toBe(code)
}

async function catchError(p: Promise<unknown>): Promise<unknown> {
  try {
    await p
  } catch (err) {
    return err
  }
  throw new Error('expected rejection')
}

const FUTURE_START = '2099-06-01T19:00:00'
const FUTURE_END = '2099-06-01T21:00:00'

function baseCreate(over: Record<string, unknown> = {}) {
  return {
    community_id: null,
    title: '測試活動',
    description: '說明',
    event_type: 'study' as const,
    start_at: FUTURE_START,
    end_at: FUTURE_END,
    location: '圖書館',
    online_url: '',
    cover_url: null,
    capacity: 10,
    rsvp_deadline: null,
    tags: [],
    ...over,
  }
}

describe('eventsMock（F41）', () => {
  beforeEach(() => {
    useMockSession()
  })

  describe('listEvents', () => {
    it('預設 upcoming：依 start_at 舊→新，不含已取消的 E10', async () => {
      const page = await eventsMock.listEvents({})
      const ids = page.items.map((e) => e.id)
      expect(ids).toContain(E.pyWorkshop)
      expect(ids).not.toContain(E.badmintonFriendly)
      const starts = page.items.map((e) => e.start_at)
      expect([...starts].sort()).toEqual(starts)
    })

    it('include_cancelled 為 true 時出現已取消的 E10', async () => {
      const page = await eventsMock.listEvents({ include_cancelled: true })
      expect(page.items.map((e) => e.id)).toContain(E.badmintonFriendly)
    })

    it('scope=past 依 start_at 新→舊', async () => {
      const page = await eventsMock.listEvents({ scope: 'past' })
      expect(page.items.length).toBeGreaterThan(0)
      const starts = page.items.map((e) => e.start_at)
      expect([...starts].sort().reverse()).toEqual(starts)
    })

    it('community_id 篩選只回該社群的活動', async () => {
      const page = await eventsMock.listEvents({ community_id: C.python, scope: 'all' })
      expect(page.items.length).toBeGreaterThan(0)
      for (const e of page.items) expect(e.community?.id).toBe(C.python)
    })

    it('mine=hosting 只回我主辦的活動（E5）', async () => {
      const page = await eventsMock.listEvents({ mine: 'hosting', scope: 'all' })
      expect(page.items.map((e) => e.id)).toContain(E.projectBrainstorm)
      expect(page.items.every((e) => e.host.id === U.demo)).toBe(true)
    })

    it('mine=attending 不含我主辦的活動，且包含我報名的 E1', async () => {
      const page = await eventsMock.listEvents({ mine: 'attending', scope: 'all' })
      const ids = page.items.map((e) => e.id)
      expect(ids).toContain(E.pyWorkshop)
      expect(ids).not.toContain(E.projectBrainstorm)
    })

    it('q 比對標題與說明（不分大小寫）', async () => {
      const page = await eventsMock.listEvents({ q: '爬蟲', scope: 'all' })
      expect(page.items.map((e) => e.id)).toContain(E.pyWorkshop)
    })
  })

  describe('getEvent', () => {
    it('demo 可看到 E3，且 is_full 為 true', async () => {
      const e = await eventsMock.getEvent(E.badmintonDoubles)
      expect(e.id).toBe(E.badmintonDoubles)
      expect(e.is_full).toBe(true)
      expect(e.rsvp_open).toBe(true)
    })

    it('私密社群活動（E5 屬社群 6）對非成員回 404 event_not_found', async () => {
      useMockSession(13)
      const err = await catchError(eventsMock.getEvent(5))
      expectApiError(err, 404, 'event_not_found')
    })

    it('不存在的活動回 404 event_not_found', async () => {
      const err = await catchError(eventsMock.getEvent(9999))
      expectApiError(err, 404, 'event_not_found')
    })

    it('主辦人沒有 rsvp 列時仍計入 going_count（E5 主辦人為 demo）', async () => {
      const e = await eventsMock.getEvent(E.projectBrainstorm)
      expect(e.going_count).toBeGreaterThanOrEqual(1)
      expect(e.my_rsvp).toBe('going')
      expect(e.can_edit).toBe(true)
    })
  })

  describe('createEvent', () => {
    it('獨立活動：主辦人自動 going，並寫入 host rsvp 列', async () => {
      const e = await eventsMock.createEvent(baseCreate())
      expect(e.host.id).toBe(U.demo)
      expect(e.going_count).toBe(1)
      expect(e.my_rsvp).toBe('going')
      expect(e.can_edit).toBe(true)
      const row = getDb().event_rsvps.find((r) => r.event_id === e.id && r.user_id === U.demo)
      expect(row?.status).toBe('going')
    })

    it('tags 寫入並回傳', async () => {
      const e = await eventsMock.createEvent(
        baseCreate({ tags: [{ category: 'skill', name: 'Python' }] }),
      )
      expect(e.tags.map((t) => t.name)).toEqual(['Python'])
    })

    it('標籤名稱為空 → 422 invalid_tag_name，且不留下孤兒活動或主辦人 RSVP', async () => {
      const db = getDb()
      const eventCount = db.events.length
      const rsvpCount = db.event_rsvps.length
      const err = await catchError(
        eventsMock.createEvent(baseCreate({ tags: [{ category: 'skill', name: '   ' }] })),
      )
      expectApiError(err, 422, 'invalid_tag_name')
      expect(db.events.length).toBe(eventCount)
      expect(db.event_rsvps.length).toBe(rsvpCount)
    })

    it('標籤類別不合法 → 422 invalid_tag_category，且不留下孤兒活動', async () => {
      const db = getDb()
      const eventCount = db.events.length
      const err = await catchError(
        eventsMock.createEvent(baseCreate({ tags: [{ category: 'food', name: 'Ramen' }] })),
      )
      expectApiError(err, 422, 'invalid_tag_category')
      expect(db.events.length).toBe(eventCount)
    })

    it('標籤超過 10 個 → 422 too_many_tags', async () => {
      const tags = Array.from({ length: 11 }, (_, i) => ({ category: 'skill', name: `tag${i}` }))
      const err = await catchError(eventsMock.createEvent(baseCreate({ tags })))
      expectApiError(err, 422, 'too_many_tags')
    })

    it('標籤名稱去除空白並不分大小寫去重', async () => {
      const e = await eventsMock.createEvent(
        baseCreate({
          tags: [
            { category: 'skill', name: ' Rust ' },
            { category: 'skill', name: 'rust' },
          ],
        }),
      )
      expect(e.tags).toHaveLength(1)
    })

    it('指定社群但非成員 → 403 not_member', async () => {
      useMockSession(13)
      const err = await catchError(eventsMock.createEvent(baseCreate({ community_id: C.project })))
      expectApiError(err, 403, 'not_member')
    })

    it('結束時間不晚於開始 → 422 invalid_time_range', async () => {
      const err = await catchError(eventsMock.createEvent(baseCreate({ end_at: FUTURE_START })))
      expectApiError(err, 422, 'invalid_time_range')
    })

    it('地點與線上連結都空白 → 422 location_required', async () => {
      const err = await catchError(eventsMock.createEvent(baseCreate({ location: '', online_url: '' })))
      expectApiError(err, 422, 'location_required')
    })

    it.each(['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x', 'meet.example.test/x'])(
      'online_url 不是 http(s) 開頭（%s）→ 422 validation_error',
      async (url) => {
        const err = await catchError(eventsMock.createEvent(baseCreate({ online_url: url })))
        expectApiError(err, 422, 'validation_error')
      },
    )

    it('online_url 為 https（大小寫不拘）可建立', async () => {
      const e = await eventsMock.createEvent(baseCreate({ online_url: 'HTTPS://meet.example.test/x' }))
      expect(e.online_url).toBe('HTTPS://meet.example.test/x')
    })

    it('報名截止晚於開始 → 422 invalid_deadline', async () => {
      const err = await catchError(
        eventsMock.createEvent(baseCreate({ rsvp_deadline: '2099-06-02T00:00:00' })),
      )
      expectApiError(err, 422, 'invalid_deadline')
    })
  })

  describe('updateEvent', () => {
    it('主辦人可修改標題', async () => {
      const e = await eventsMock.updateEvent(E.projectBrainstorm, { title: '新標題' })
      expect(e.title).toBe('新標題')
    })

    it('非主辦、非社群管理員 → 403 cannot_edit_event（E6 為獨立活動，主辦人是阿哲）', async () => {
      const err = await catchError(eventsMock.updateEvent(E.econReview, { title: 'x' }))
      expectApiError(err, 403, 'cannot_edit_event')
    })

    it('名額低於目前報名人數 → 409 capacity_below_going', async () => {
      const err = await catchError(eventsMock.updateEvent(E.projectBrainstorm, { capacity: 0 }))
      expectApiError(err, 409, 'capacity_below_going')
    })

    it.each(['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,x'])(
      'online_url 不是 http(s) 開頭（%s）→ 422 validation_error',
      async (url) => {
        const err = await catchError(eventsMock.updateEvent(E.projectBrainstorm, { online_url: url }))
        expectApiError(err, 422, 'validation_error')
      },
    )

    it('標籤不合法 → 422 且活動欄位與標籤都不被修改', async () => {
      const db = getDb()
      const before = db.events.find((e) => e.id === E.projectBrainstorm)!
      const titleBefore = before.title
      const tagsBefore = db.event_tags.filter((et) => et.event_id === E.projectBrainstorm)
      const err = await catchError(
        eventsMock.updateEvent(E.projectBrainstorm, {
          title: '不應寫入',
          tags: [{ category: 'food' as never, name: 'Ramen' }],
        }),
      )
      expectApiError(err, 422, 'invalid_tag_category')
      expect(before.title).toBe(titleBefore)
      expect(db.event_tags.filter((et) => et.event_id === E.projectBrainstorm)).toEqual(tagsBefore)
    })

    it('提供 tags 時整組取代活動標籤', async () => {
      const e = await eventsMock.updateEvent(E.projectBrainstorm, {
        tags: [{ category: 'skill', name: 'Go' }],
      })
      expect(e.tags.map((t) => t.name)).toEqual(['Go'])
    })
  })

  describe('cancelEvent', () => {
    it('取消後狀態為 cancelled，且不再出現在預設列表', async () => {
      const e = await eventsMock.cancelEvent(E.projectBrainstorm)
      expect(e.status).toBe('cancelled')
      const page = await eventsMock.listEvents({ scope: 'all' })
      expect(page.items.map((x) => x.id)).not.toContain(E.projectBrainstorm)
    })

    it('已取消再取消 → 409 already_cancelled', async () => {
      await eventsMock.cancelEvent(E.projectBrainstorm)
      const err = await catchError(eventsMock.cancelEvent(E.projectBrainstorm))
      expectApiError(err, 409, 'already_cancelled')
    })

    it('非主辦人 → 403 cannot_edit_event', async () => {
      const err = await catchError(eventsMock.cancelEvent(E.econReview))
      expectApiError(err, 403, 'cannot_edit_event')
    })
  })

  describe('rsvpEvent', () => {
    it('E3 額滿：going → 409 event_full', async () => {
      const err = await catchError(eventsMock.rsvpEvent(E.badmintonDoubles, { status: 'going' }))
      expectApiError(err, 409, 'event_full')
    })

    it('E3 額滿：maybe 不受人數限制，成功', async () => {
      const out = await eventsMock.rsvpEvent(E.badmintonDoubles, { status: 'maybe' })
      expect(out.event.my_rsvp).toBe('maybe')
      expect(out.event.going_count).toBe(4)
    })

    it('E6 報名已截止 → 409 rsvp_closed', async () => {
      const err = await catchError(eventsMock.rsvpEvent(E.econReview, { status: 'going' }))
      expectApiError(err, 409, 'rsvp_closed')
    })

    it('E4 going 回傳與 demo 自訂行程重疊的 conflicts（含 entry）', async () => {
      const out = await eventsMock.rsvpEvent(E.photoWalk, { status: 'going' })
      expect(out.conflicts.length).toBeGreaterThan(0)
      expect(out.conflicts.some((c) => c.source === 'entry')).toBe(true)
      expect(out.conflicts.every((c) => !(c.source === 'event' && c.id === E.photoWalk))).toBe(true)
    })

    it('not_going 時 conflicts 為空陣列', async () => {
      const out = await eventsMock.rsvpEvent(E.photoWalk, { status: 'not_going' })
      expect(out.conflicts).toEqual([])
      expect(out.event.my_rsvp).toBe('not_going')
    })

    it('主辦人改成 maybe → 400 host_must_attend', async () => {
      const err = await catchError(eventsMock.rsvpEvent(E.projectBrainstorm, { status: 'maybe' }))
      expectApiError(err, 400, 'host_must_attend')
    })

    it('私密社群活動非成員 → 404 event_not_found', async () => {
      useMockSession(13)
      const err = await catchError(eventsMock.rsvpEvent(5, { status: 'going' }))
      expectApiError(err, 404, 'event_not_found')
    })

    it('status 不在 going/maybe/not_going → 422 validation_error', async () => {
      const err = await catchError(
        eventsMock.rsvpEvent(E.pyWorkshop, { status: 'interested' as never }),
      )
      expectApiError(err, 422, 'validation_error')
    })
  })

  describe('cancelRsvp', () => {
    it('取消報名後 my_rsvp 變為 null', async () => {
      await eventsMock.cancelRsvp(E.pyWorkshop)
      const e = await eventsMock.getEvent(E.pyWorkshop)
      expect(e.my_rsvp).toBeNull()
    })

    it('主辦人取消報名 → 400 host_must_attend', async () => {
      const err = await catchError(eventsMock.cancelRsvp(E.projectBrainstorm))
      expectApiError(err, 400, 'host_must_attend')
    })

    it('報名已截止 → 409 rsvp_closed', async () => {
      const err = await catchError(eventsMock.cancelRsvp(E.econReview))
      expectApiError(err, 409, 'rsvp_closed')
    })
  })
})
