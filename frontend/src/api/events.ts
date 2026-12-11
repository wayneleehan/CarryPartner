import type { EventsApi } from './contracts'
import { pickImpl } from './mode'
import { eventsHttp } from './http/events'
import { eventsMock } from './mock/handlers/events'
import { eventsSupabase } from './supabase/events'

const impl: EventsApi = pickImpl({ mock: eventsMock, http: eventsHttp, supabase: eventsSupabase })
export const {
  listEvents,
  getEvent,
  createEvent,
  updateEvent,
  cancelEvent,
  rsvpEvent,
  cancelRsvp,
} = impl
