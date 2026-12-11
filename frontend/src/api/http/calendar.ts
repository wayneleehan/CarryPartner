import type { CalendarApi } from '../contracts'
import { api } from '@/api/http'
import type {
  CalendarEntryIn,
  CalendarEntryOut,
  CalendarItem,
  Counters,
  ExchangeCreateIn,
  ExchangeRecord,
} from '../types'

export const calendarHttp: CalendarApi = {
  getCalendar: (p) => api<CalendarItem[]>('/api/calendar', { query: { ...p } }),
  checkConflicts: (p) => api<CalendarItem[]>('/api/calendar/conflicts', { query: { ...p } }),
  createCalendarEntry: (b) => api<CalendarEntryOut>('/api/calendar/entries', { method: 'POST', body: b }),
  updateCalendarEntry: (id, b: Partial<CalendarEntryIn>) =>
    api<CalendarEntryOut>(`/api/calendar/entries/${id}`, { method: 'PATCH', body: b }),
  deleteCalendarEntry: (id) => api<void>(`/api/calendar/entries/${id}`, { method: 'DELETE' }),
  listExchanges: () => api<ExchangeRecord[]>('/api/me/exchanges'),
  createExchange: (b: ExchangeCreateIn) => api<ExchangeRecord>('/api/me/exchanges', { method: 'POST', body: b }),
  deleteExchange: (id) => api<void>(`/api/me/exchanges/${id}`, { method: 'DELETE' }),
  getCounters: () => api<Counters>('/api/me/counters'),
}
