import type { UsersApi } from '../contracts'
import { api } from '@/api/http'
import type {
  BadgeSummary,
  IdOut,
  MyBadge,
  Profile,
  UserCard,
  UserSummary,
} from '../types'

export const usersHttp: UsersApi = {
  getProfile: (id) => api<Profile>(`/api/users/${id}`),
  saveUser: (id) => api<void>(`/api/users/${id}/save`, { method: 'POST' }),
  unsaveUser: (id) => api<void>(`/api/users/${id}/save`, { method: 'DELETE' }),
  listSavedUsers: () => api<UserCard[]>('/api/me/saved-users'),
  blockUser: (id) => api<void>(`/api/users/${id}/block`, { method: 'POST' }),
  unblockUser: (id) => api<void>(`/api/users/${id}/block`, { method: 'DELETE' }),
  listBlocks: () => api<UserSummary[]>('/api/me/blocks'),
  reportUser: (b) => api<IdOut>('/api/reports', { method: 'POST', body: b }),
  giveBadge: (userId, b) => api<BadgeSummary[]>(`/api/users/${userId}/badges`, { method: 'POST', body: b }),
  withdrawBadge: (userId, t) => api<void>(`/api/users/${userId}/badges/${t}`, { method: 'DELETE' }),
  listMyBadges: () => api<MyBadge[]>('/api/me/badges'),
  hideMyBadge: (id) => api<void>(`/api/me/badges/${id}`, { method: 'DELETE' }),
  restoreMyBadge: (id) => api<void>(`/api/me/badges/${id}/restore`, { method: 'POST' }),
}
