import type { DiscoverApi } from './contracts'
import { pickImpl } from './mode'
import { discoverHttp } from './http/discover'
import { discoverMock } from './mock/handlers/discover'
import { discoverSupabase } from './supabase/discover'

const impl: DiscoverApi = pickImpl({ mock: discoverMock, http: discoverHttp, supabase: discoverSupabase })
export const {
  getRecommendations,
  searchPeople,
  searchAll,
  getTopicStats,
  getPublicPeers,
} = impl
