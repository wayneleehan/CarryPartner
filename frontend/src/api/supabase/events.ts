// 活動與 RSVP（backend plan T9）。RSVP 的 conflicts 在 client 以行事曆視窗計算（§1.4）。
import type { EventsApi } from '../contracts'
import type { EventDetail, EventSummary, Page } from '../types'
import { conflictsFor } from './calendar'
import { callRpc } from './rpc'

export const eventsSupabase: EventsApi = {
  listEvents: (q) => callRpc<Page<EventSummary>>('api_list_events', { p_query: q }),
  getEvent: (id) => callRpc<EventDetail>('api_get_event', { p_id: id }),
  createEvent: (b) => callRpc<EventDetail>('api_create_event', { p_body: b }),
  updateEvent: (id, b) => callRpc<EventDetail>('api_update_event', { p_id: id, p_body: b }),
  cancelEvent: (id) => callRpc<EventDetail>('api_cancel_event', { p_id: id }),

  async rsvpEvent(id, b) {
    const event = await callRpc<EventDetail>('api_rsvp_event', { p_id: id, p_body: b })
    // §11.3：going／maybe 才計算衝突，且排除此活動本身；not_going 一律 []。
    const conflicts =
      b.status === 'not_going' ? [] : await conflictsFor(event.start_at, event.end_at, { event_id: id })
    return { event, conflicts }
  },

  async cancelRsvp(id) {
    await callRpc('api_cancel_rsvp', { p_id: id })
  },
}
