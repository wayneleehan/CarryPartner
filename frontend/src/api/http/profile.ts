import type { ProfileApi } from '../contracts'
import { api } from '@/api/http'
import type { Me, TagRef, UserTag } from '../types'

export const profileHttp: ProfileApi = {
  updateProfile: (b) => api<Me>('/api/me/profile', { method: 'PATCH', body: b }),
  listMyTags: () => api<UserTag[]>('/api/me/tags'),
  addMyTag: (b) => api<UserTag>('/api/me/tags', { method: 'POST', body: b }),
  updateMyTag: (id, b) => api<UserTag>(`/api/me/tags/${id}`, { method: 'PATCH', body: b }),
  deleteMyTag: (id) => api<void>(`/api/me/tags/${id}`, { method: 'DELETE' }),
  searchTags: (p) => api<TagRef[]>('/api/tags', { query: { ...p } }),
}
