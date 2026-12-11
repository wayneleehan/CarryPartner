import type { CalendarApi } from './contracts'
import { pickImpl } from './mode'
import { calendarHttp } from './http/calendar'
import { calendarMock } from './mock/handlers/calendar'
import { calendarSupabase } from './supabase/calendar'

const impl: CalendarApi = pickImpl({ mock: calendarMock, http: calendarHttp, supabase: calendarSupabase })
export const {
  getCalendar,
  checkConflicts,
  createCalendarEntry,
  updateCalendarEntry,
  deleteCalendarEntry,
  listExchanges,
  createExchange,
  deleteExchange,
  getCounters,
} = impl
