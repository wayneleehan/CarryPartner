import type { DiscoverApi } from '../contracts'
import { api } from '@/api/http'
import type { Page, PublicPeers, SearchResults, TopicStat, UserCard } from '../types'

export const discoverHttp: DiscoverApi = {
  getRecommendations: (limit) =>
    api<UserCard[]>('/api/match/recommendations', { query: { limit } }),
  searchPeople: (q) => api<Page<UserCard>>('/api/users', { query: { ...q } }),
  searchAll: (p) => api<SearchResults>('/api/search', { query: { ...p } }),
  getTopicStats: () => api<TopicStat[]>('/api/explore/topics'),
  getPublicPeers: (limit) => api<PublicPeers>('/api/public/peers', { query: { limit } }),
}
