import { inject, type InjectionKey, type Ref } from 'vue'
import type { CommunityDetail } from '@/api/types'

// 社群頁外框（CommunityView）與子分頁之間的 provide／inject 契約（plan F11、spec §12.4）。
export interface CommunityContext {
  community: Ref<CommunityDetail | null>
  reload: () => Promise<void>
}

export const CommunityKey: InjectionKey<CommunityContext> = Symbol('community')

// 社群外框與所有子分頁的路由名稱；離開社群頁的轉場期間 route 已是別的頁面，據此判斷是否還在社群頁。
export const COMMUNITY_ROUTE_NAMES: ReadonlySet<unknown> = new Set([
  'community',
  'community-about',
  'community-discussion',
  'community-announcements',
  'community-goals',
  'community-events',
  'community-members',
  'community-manage',
])

export function isCommunityRoute(name: unknown): boolean {
  return COMMUNITY_ROUTE_NAMES.has(name)
}

/** 只能在 CommunityView 的子元件中使用；沒有 provide 時拋錯。 */
export function useCommunityContext(): CommunityContext {
  const ctx = inject(CommunityKey, null)
  if (!ctx) {
    throw new Error('useCommunityContext() 必須在 CommunityView 底下使用')
  }
  return ctx
}
