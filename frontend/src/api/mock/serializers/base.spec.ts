import { describe, expect, it } from 'vitest'
import { emptyDb } from '../db'
import type { InvitationRow, MockDb, TagRow, UserRow, UserTagRow } from '../schema'
import {
  blockedIdsFor,
  connectionStatus,
  headlineTag,
  isBlockedEitherWay,
  profileCompleted,
} from './base'

function userRow(id: number, extra: Partial<UserRow> = {}): UserRow {
  return {
    id,
    username: `user${id}`,
    email: `user${id}@example.com`,
    password: 'demo1234',
    nickname: `U${id}`,
    avatar_url: null,
    school: '國立政治大學',
    department: '資訊管理學系',
    grade: '大二',
    bio: '',
    collab_modes: [],
    time_slots: [],
    is_active: true,
    created_at: '2026-12-01T00:00:00',
    updated_at: '2026-12-01T00:00:00',
    ...extra,
  }
}

function tagRow(id: number, category: TagRow['category'], name: string): TagRow {
  return {
    id,
    name,
    name_key: name.toLowerCase(),
    category,
    is_preset: true,
    created_by: null,
    created_at: '2026-12-01T00:00:00',
  }
}

function invitation(id: number, sender: number, receiver: number, status: InvitationRow['status'] = 'pending'): InvitationRow {
  return {
    id,
    sender_id: sender,
    receiver_id: receiver,
    purpose: 'course',
    message: '',
    status,
    post_id: null,
    created_at: '2026-12-01T00:00:00',
    responded_at: null,
  }
}

function userTag(id: number, user_id: number, tag_id: number, kind: UserTagRow['kind']): UserTagRow {
  return { id, user_id, tag_id, kind, note: '', created_at: '2026-12-01T00:00:00' }
}

function db(): MockDb {
  const d = emptyDb()
  d.users = [userRow(1), userRow(2), userRow(3)]
  return d
}

describe('connectionStatus（五種狀態）', () => {
  it('self：自己看自己', () => {
    expect(connectionStatus(db(), 1, 1)).toBe('self')
  })

  it('connected：connections 中有這對（不分順序）', () => {
    const d = db()
    d.connections.push({ id: 1, user_a_id: 1, user_b_id: 2, purpose: 'course', invitation_id: null, created_at: '2026-12-01T00:00:00' })
    expect(connectionStatus(d, 1, 2)).toBe('connected')
    expect(connectionStatus(d, 2, 1)).toBe('connected')
  })

  it('pending_sent：我是寄件者的 pending 邀請', () => {
    const d = db()
    d.invitations.push(invitation(1, 1, 3))
    expect(connectionStatus(d, 1, 3)).toBe('pending_sent')
  })

  it('pending_received：我是收件者的 pending 邀請', () => {
    const d = db()
    d.invitations.push(invitation(1, 3, 1))
    expect(connectionStatus(d, 1, 3)).toBe('pending_received')
  })

  it('none：沒有連結也沒有 pending（已回覆的邀請不算）', () => {
    const d = db()
    d.invitations.push(invitation(1, 1, 3, 'declined'))
    expect(connectionStatus(d, 1, 3)).toBe('none')
    expect(connectionStatus(d, 1, 2)).toBe('none')
  })
})

describe('封鎖', () => {
  it('isBlockedEitherWay 雙向判斷', () => {
    const d = db()
    d.blocks.push({ id: 1, blocker_id: 1, blocked_id: 2, created_at: '2026-12-01T00:00:00' })
    expect(isBlockedEitherWay(d, 1, 2)).toBe(true)
    expect(isBlockedEitherWay(d, 2, 1)).toBe(true)
    expect(isBlockedEitherWay(d, 1, 3)).toBe(false)
  })

  it('blockedIdsFor 包含我封鎖的與封鎖我的', () => {
    const d = db()
    d.blocks.push({ id: 1, blocker_id: 1, blocked_id: 2, created_at: '2026-12-01T00:00:00' })
    d.blocks.push({ id: 2, blocker_id: 3, blocked_id: 1, created_at: '2026-12-01T00:00:00' })
    expect([...blockedIdsFor(d, 1)].sort()).toEqual([2, 3])
  })
})

describe('profileCompleted 與 headlineTag', () => {
  it('缺科系或沒有 want／need 標籤時為 false', () => {
    const d = db()
    d.tags.push(tagRow(1, 'skill', 'Python'))
    d.user_tags.push(userTag(1, 1, 1, 'have'))
    expect(profileCompleted(d, 1)).toBe(false)
    d.users[0].department = ''
    d.user_tags.push(userTag(2, 1, 1, 'want'))
    expect(profileCompleted(d, 1)).toBe(false)
  })

  it('學校、科系、年級、have（非 trait）、want 都有時為 true', () => {
    const d = db()
    d.tags.push(tagRow(1, 'skill', 'Python'), tagRow(2, 'course', '經濟學原理'))
    d.user_tags.push(userTag(1, 1, 1, 'have'), userTag(2, 1, 2, 'want'))
    expect(profileCompleted(d, 1)).toBe(true)
  })

  it('只有 trait 的 have 不算完成', () => {
    const d = db()
    d.tags.push(tagRow(1, 'trait', '細心'), tagRow(2, 'course', '經濟學原理'))
    d.user_tags.push(userTag(1, 1, 1, 'have'), userTag(2, 1, 2, 'want'))
    expect(profileCompleted(d, 1)).toBe(false)
  })

  it('headlineTag 取第一個非 trait 的 have 標籤名稱', () => {
    const d = db()
    d.tags.push(tagRow(1, 'trait', '細心'), tagRow(2, 'skill', 'Excel'), tagRow(3, 'interest', '攝影'))
    d.user_tags.push(userTag(1, 1, 1, 'have'), userTag(2, 1, 2, 'have'), userTag(3, 1, 3, 'have'))
    expect(headlineTag(d, 1)).toBe('Excel')
    expect(headlineTag(d, 2)).toBeNull()
  })
})
