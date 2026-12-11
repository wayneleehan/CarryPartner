import type { AuthApi } from '../contracts'
import { api } from '@/api/http'
import type { Me, TokenOut } from '../types'

export const authHttp: AuthApi = {
  register: (b) => api<TokenOut>('/api/auth/register', { method: 'POST', body: b }),
  login: (b) => api<TokenOut>('/api/auth/login', { method: 'POST', body: b }),
  logout: () => api<void>('/api/auth/logout', { method: 'POST' }),
  fetchMe: () => api<Me>('/api/auth/me'),
  changePassword: (b) => api<void>('/api/auth/change-password', { method: 'POST', body: b }),
  deleteAccount: (confirm) => api<void>('/api/auth/account', { method: 'DELETE', body: { confirm } }),
}
