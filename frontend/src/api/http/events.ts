import type { EventsApi } from '../contracts'
import { api } from '@/api/http'
import type { EventDetail, EventSummary, Page, RsvpOut } from '../types'

export const eventsHttp: EventsApi = {
  listEvents: (q) => api<Page<EventSummary>>('/api/events', { query: { ...q } }),
  getEvent: (id) => api<EventDetail>(`/api/events/${id}`),
  createEvent: (b) => api<EventDetail>('/api/events', { method: 'POST', body: b }),
  updateEvent: (id, b) => api<EventDetail>(`/api/events/${id}`, { method: 'PATCH', body: b }),
  cancelEvent: (id) => api<EventDetail>(`/api/events/${id}/cancel`, { method: 'POST' }),
  rsvpEvent: (id, b) => api<RsvpOut>(`/api/events/${id}/rsvp`, { method: 'PUT', body: b }),
  cancelRsvp: (id) => api<void>(`/api/events/${id}/rsvp`, { method: 'DELETE' }),
}
