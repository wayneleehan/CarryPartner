import { describe, expect, it } from 'vitest'
import {
  canRemoveMember,
  canToggleAdmin,
  canViewContent,
  inviteLink,
  isAdmin,
  isMember,
  isOwner,
} from './communityAccess'

describe('communityAccess', () => {
  it('owner is member and admin, admin is member and admin, member is neither', () => {
    expect(isMember({ my_role: 'owner', visibility: 'public' })).toBe(true)
    expect(isAdmin({ my_role: 'owner', visibility: 'public' })).toBe(true)
    expect(isOwner({ my_role: 'owner', visibility: 'public' })).toBe(true)

    expect(isAdmin({ my_role: 'admin', visibility: 'private' })).toBe(true)
    expect(isOwner({ my_role: 'admin', visibility: 'private' })).toBe(false)

    expect(isMember({ my_role: 'member', visibility: 'private' })).toBe(true)
    expect(isAdmin({ my_role: 'member', visibility: 'private' })).toBe(false)

    expect(isMember({ my_role: null, visibility: 'public' })).toBe(false)
    expect(isAdmin({ my_role: null, visibility: 'public' })).toBe(false)
  })

  it('public communities are viewable by anyone, private only by members', () => {
    expect(canViewContent({ my_role: null, visibility: 'public' })).toBe(true)
    expect(canViewContent({ my_role: null, visibility: 'private' })).toBe(false)
    expect(canViewContent({ my_role: 'member', visibility: 'private' })).toBe(true)
  })

  it('builds the invite link from origin, id and code', () => {
    expect(inviteLink('https://example.test', 12, 'abc123')).toBe(
      'https://example.test/communities/12?code=abc123',
    )
  })
})

describe('member action permissions', () => {
  const ME = 1
  const OTHER = 2
  const roles = ['owner', 'admin', 'member'] as const
  type Role = (typeof roles)[number]

  // 依操作者角色與目標角色產生預期結果（目標可以是自己或他人）
  const expectedToggle: Record<Role, Record<Role, boolean>> = {
    owner: { owner: false, admin: true, member: true },
    admin: { owner: false, admin: false, member: false },
    member: { owner: false, admin: false, member: false },
  }
  const expectedRemove: Record<Role, Record<Role, boolean>> = {
    owner: { owner: false, admin: true, member: true },
    admin: { owner: false, admin: false, member: true },
    member: { owner: false, admin: false, member: false },
  }

  for (const actorRole of roles) {
    for (const targetRole of roles) {
      it(`actor ${actorRole} vs target ${targetRole} (other user)`, () => {
        const actor = { my_role: actorRole, meId: ME }
        const target = { role: targetRole, user: { id: OTHER } }
        expect(canToggleAdmin(actor, target)).toBe(expectedToggle[actorRole][targetRole])
        expect(canRemoveMember(actor, target)).toBe(expectedRemove[actorRole][targetRole])
      })
    }
  }

  for (const actorRole of roles) {
    for (const targetRole of roles) {
      it(`actor ${actorRole} vs target ${targetRole} (self) can do nothing`, () => {
        const actor = { my_role: actorRole, meId: ME }
        const target = { role: targetRole, user: { id: ME } }
        expect(canToggleAdmin(actor, target)).toBe(false)
        expect(canRemoveMember(actor, target)).toBe(false)
      })
    }
  }
})
