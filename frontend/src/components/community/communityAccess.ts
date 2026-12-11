import type { CommunitySummary, MemberRole } from '@/api/types'

// 社群頁的角色判斷（純函式）。角色只看 my_role；後端仍是最終權限來源。
type AccessSubject = Pick<CommunitySummary, 'my_role' | 'visibility'>

/** 是否為社群成員（建立者、管理員、一般成員）。 */
export function isMember(c: AccessSubject): boolean {
  return c.my_role !== null
}

/** 建立者或管理員。 */
export function isAdmin(c: AccessSubject): boolean {
  return c.my_role === 'owner' || c.my_role === 'admin'
}

/** 只有建立者。 */
export function isOwner(c: AccessSubject): boolean {
  return c.my_role === 'owner'
}

/**
 * 是否可看社群內容分頁（討論、公告、目標、活動、成員、管理）。
 * 公開社群：所有人；私密社群：只有成員（spec §12.2，私密非成員只剩簡介）。
 */
export function canViewContent(c: AccessSubject): boolean {
  return c.visibility === 'public' || isMember(c)
}

/** 邀請連結：`{origin}/communities/{id}?code={invite_code}`（spec §12.2、F28）。 */
export function inviteLink(origin: string, communityId: number, inviteCode: string): string {
  return `${origin}/communities/${communityId}?code=${inviteCode}`
}

/** 目標成員（列表中的一列）：只需要角色與使用者 id。 */
export interface MemberTarget {
  role: MemberRole
  user: { id: number }
}

/** 操作者：目前使用者在該社群的角色（community.my_role）與自己的使用者 id。 */
export interface MemberActor {
  my_role: MemberRole | null
  meId: number | null
}

/** 只有建立者能設定管理員；不能動建立者與自己。 */
export function canToggleAdmin(actor: MemberActor, target: MemberTarget): boolean {
  return actor.my_role === 'owner' && target.role !== 'owner' && target.user.id !== actor.meId
}

/**
 * 移除成員：建立者可移除管理員與一般成員；管理員只能移除一般成員；
 * 不能移除建立者與自己（自己退出走社群頁的退出流程）。
 */
export function canRemoveMember(actor: MemberActor, target: MemberTarget): boolean {
  if (target.role === 'owner' || target.user.id === actor.meId) return false
  if (actor.my_role === 'owner') return true
  return actor.my_role === 'admin' && target.role === 'member'
}
