import type { InvitationsApi } from '../contracts'
import { api } from '@/api/http'
import type { AcceptOut, Connection, Invitation } from '../types'

export const invitationsHttp: InvitationsApi = {
  sendInvitation: (b) => api<Invitation>('/api/invitations', { method: 'POST', body: b }),
  listInvitations: (p) => api<Invitation[]>('/api/invitations', { query: { box: p?.box, status: p?.status } }),
  acceptInvitation: (id) => api<AcceptOut>(`/api/invitations/${id}/accept`, { method: 'POST' }),
  declineInvitation: (id) => api<Invitation>(`/api/invitations/${id}/decline`, { method: 'POST' }),
  cancelInvitation: (id) => api<Invitation>(`/api/invitations/${id}/cancel`, { method: 'POST' }),
  listConnections: (q) => api<Connection[]>('/api/connections', { query: { q } }),
  removeConnection: (id) => api<void>(`/api/connections/${id}`, { method: 'DELETE' }),
}
