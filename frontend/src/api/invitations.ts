import type { InvitationsApi } from './contracts'
import { pickImpl } from './mode'
import { invitationsHttp } from './http/invitations'
import { invitationsMock } from './mock/handlers/invitations'
import { invitationsSupabase } from './supabase/invitations'

const impl: InvitationsApi = pickImpl({ mock: invitationsMock, http: invitationsHttp, supabase: invitationsSupabase })
export const {
  sendInvitation,
  listInvitations,
  acceptInvitation,
  declineInvitation,
  cancelInvitation,
  listConnections,
  removeConnection,
} = impl
