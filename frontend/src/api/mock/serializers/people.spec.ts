import { describe, expect, it } from 'vitest'
import { BADGE_META } from '@/constants'
import { FALLBACK_MATCH, makeFallbackMatch } from '../logic/matching'
import { emptyDb } from '../db'
import type {
  BadgeRow,
  ConnectionRow,
  ExchangeRecordRow,
  InvitationRow,
  MessageRow,
  MockDb,
  TagRow,
  UserRow,
  UserTagRow,
} from '../schema'
import {
  connection,
  conversations,
  invitation,
  matchProfile,
  me,
  message,
  myBadge,
  profile,
  unreadTotal,
  userCard,
  userTag,
} from './people'

const T0 = '2026-12-01T10:00:00'

function userRow(id: number, extra: Partial<UserRow> = {}): UserRow {
  return {
    id,
    username: `user${id}`,
    email: `user${id}@example.com`,
    password: 'demo1234',
    nickname: `暱稱${id}`,
    avatar_url: null,
    school: '國立政治大學',
    department: '資訊管理學系',
    grade: '大二',
    bio: `自我介紹${id}`,
    collab_modes: ['online', 'offline'],
    time_slots: ['weekday_night'],
    is_active: true,
    created_at: T0,
    updated_at: T0,
    ...extra,
  }
}

function tagRow(id: number, category: TagRow['category'], name: string): TagRow {
  return { id, name, name_key: name.toLowerCase(), category, is_preset: true, created_by: null, created_at: T0 }
}

function userTagRow(id: number, user_id: number, tag_id: number, kind: UserTagRow['kind'], note = ''): UserTagRow {
  return { id, user_id, tag_id, kind, note, created_at: T0 }
}

function connRow(id: number, a: number, b: number, invitation_id: number | null = null): ConnectionRow {
  return {
    id,
    user_a_id: Math.min(a, b),
    user_b_id: Math.max(a, b),
    purpose: 'course',
    invitation_id,
    created_at: T0,
  }
}

function invRow(id: number, sender_id: number, receiver_id: number, extra: Partial<InvitationRow> = {}): InvitationRow {
  return {
    id,
    sender_id,
    receiver_id,
    purpose: 'skill',
    message: '一起練習吧',
    status: 'pending',
    post_id: null,
    created_at: T0,
    responded_at: null,
    ...extra,
  }
}

function msgRow(id: number, sender_id: number, receiver_id: number, created_at: string, read_at: string | null = null): MessageRow {
  return { id, sender_id, receiver_id, body: `訊息${id}`, created_at, read_at }
}

/** 1 = 我；2、3、4 為對象。標籤：course 10、skill 11、trait 12、need 13、interest 14。 */
function sampleDb(): MockDb {
  const db = emptyDb()
  db.users = [userRow(1), userRow(2, { nickname: '小明' }), userRow(3), userRow(4)]
  db.tags = [
    tagRow(10, 'course', '微積分'),
    tagRow(11, 'skill', 'Python'),
    tagRow(12, 'trait', '細心'),
    tagRow(13, 'need', '期末一起讀'),
    tagRow(14, 'interest', '爵士樂'),
  ]
  db.user_tags = [
    userTagRow(1, 2, 11, 'have'),
    userTagRow(2, 2, 10, 'have'),
    userTagRow(3, 2, 12, 'have'),
    userTagRow(4, 2, 13, 'want'),
    userTagRow(5, 2, 14, 'want'),
  ]
  return db
}

describe('userTag', () => {
  it('帶出標籤參照、kind 與 note', () => {
    const db = sampleDb()
    db.user_tags.push(userTagRow(9, 2, 10, 'want', '想補強'))
    expect(userTag(db, db.user_tags[db.user_tags.length - 1])).toEqual({
      id: 9,
      tag: { id: 10, name: '微積分', category: 'course' },
      kind: 'want',
      note: '想補強',
    })
  })
})

describe('me', () => {
  it('回傳自己的完整欄位並計算 profile_completed', () => {
    const db = sampleDb()
    const m = me(db, 1)
    expect(m).toMatchObject({
      id: 1,
      username: 'user1',
      email: 'user1@example.com',
      bio: '自我介紹1',
      grade: '大二',
      profile_completed: false,
      created_at: T0,
    })
    // user 2 有 have（非 trait）且有 want，三項基本資料皆非空 → 完成
    expect(me(db, 2).profile_completed).toBe(true)
  })

  it('回傳的陣列是複本，改它不會影響 db', () => {
    const db = sampleDb()
    const m = me(db, 2)
    m.collab_modes.push('group')
    m.time_slots.length = 0
    expect(db.users[1].collab_modes).toEqual(['online', 'offline'])
    expect(db.users[1].time_slots).toEqual(['weekday_night'])
  })
})

describe('matchProfile', () => {
  it('have／want 依類別分桶，值為 tag_id → 名稱', () => {
    const db = sampleDb()
    const mp = matchProfile(db, 2)
    expect(mp.user_id).toBe(2)
    expect(mp.have).toEqual({ skill: { 11: 'Python' }, course: { 10: '微積分' }, trait: { 12: '細心' } })
    expect(mp.want).toEqual({ need: { 13: '期末一起讀' }, interest: { 14: '爵士樂' } })
    expect(mp.modes).toEqual(['online', 'offline'])
    expect(mp.slots).toEqual(['weekday_night'])
  })
})

describe('userCard', () => {
  it('標籤分組正確：have 不含 trait、want 不含 need，trait 與 need 各自獨立', () => {
    const db = sampleDb()
    const card = userCard(db, 1, 2, null)
    expect(card.have_tags.map((t) => t.name)).toEqual(['微積分', 'Python'])
    expect(card.want_tags.map((t) => t.name)).toEqual(['爵士樂'])
    expect(card.trait_tags.map((t) => t.name)).toEqual(['細心'])
    expect(card.need_tags.map((t) => t.name)).toEqual(['期末一起讀'])
    expect(card.have_tags.every((t) => t.category !== 'trait')).toBe(true)
    expect(card.want_tags.every((t) => t.category !== 'need')).toBe(true)
  })

  it('標籤依 tag.id 遞增排序，並帶出 UserSummary 欄位', () => {
    const db = sampleDb()
    const card = userCard(db, 1, 2, null)
    expect(card.have_tags.map((t) => t.id)).toEqual([10, 11])
    expect(card).toMatchObject({ id: 2, nickname: '小明', school: '國立政治大學', grade: '大二' })
    expect(card.collab_modes).toEqual(['online', 'offline'])
    expect(card.time_slots).toEqual(['weekday_night'])
  })

  it('is_saved 與 connection_status 依 viewer 計算', () => {
    const db = sampleDb()
    db.saved_users.push({ user_id: 1, target_id: 2, created_at: T0 })
    db.connections.push(connRow(1, 1, 3))
    expect(userCard(db, 1, 2, null).is_saved).toBe(true)
    expect(userCard(db, 2, 1, null).is_saved).toBe(false)
    expect(userCard(db, 1, 2, null).connection_status).toBe('none')
    expect(userCard(db, 1, 3, null).connection_status).toBe('connected')
    expect(userCard(db, 1, 1, null).connection_status).toBe('self')
  })

  it('match 為 null 時保持 null；傳入的 match 會被複製', () => {
    const db = sampleDb()
    expect(userCard(db, 1, 2, null).match).toBeNull()
    const m = { score: 6, two_way: false, reasons: ['原因'] }
    const card = userCard(db, 1, 2, m)
    card.match!.reasons.push('改了')
    expect(m.reasons).toEqual(['原因'])
  })

  it('補位用 makeFallbackMatch() 得到可變物件，不會改到凍結的 FALLBACK_MATCH', () => {
    const db = sampleDb()
    const card = userCard(db, 1, 2, makeFallbackMatch())
    expect(Object.isFrozen(card.match!.reasons)).toBe(false)
    expect(() => card.match!.reasons.push('補充')).not.toThrow()
    expect(FALLBACK_MATCH.reasons).toEqual(['新加入的同學，打聲招呼吧'])
  })
})

describe('profile', () => {
  it('match 固定為 null，並帶出 bio 與完整標籤（依類別順序、需求標籤殿後）', () => {
    const db = sampleDb()
    const p = profile(db, 1, 2)
    expect(p.match).toBeNull()
    expect(p.bio).toBe('自我介紹2')
    // §5.2 順序：course → skill → language → sport → interest → trait，需求標籤殿後
    expect(p.tags.map((t) => t.tag.name)).toEqual(['微積分', 'Python', '爵士樂', '細心', '期末一起讀'])
    expect(p.tags[0]).toMatchObject({ kind: 'have', note: '' })
  })

  it('stats：connection_count、exchange_count（任一方向）、badge_count（只算未隱藏）', () => {
    const db = sampleDb()
    db.connections.push(connRow(1, 2, 3), connRow(2, 2, 4), connRow(3, 1, 4))
    const exchanges: ExchangeRecordRow[] = [
      { id: 1, user_id: 2, partner_id: 1, event_id: null, title: 'a', happened_at: T0, note: '', created_at: T0 },
      { id: 2, user_id: 3, partner_id: 2, event_id: null, title: 'b', happened_at: T0, note: '', created_at: T0 },
      { id: 3, user_id: 1, partner_id: 3, event_id: null, title: 'c', happened_at: T0, note: '', created_at: T0 },
    ]
    db.exchange_records = exchanges
    db.badges = [
      { id: 1, receiver_id: 2, giver_id: 1, badge_type: 'helpful', hidden: false, created_at: T0 },
      { id: 2, receiver_id: 2, giver_id: 3, badge_type: 'helpful', hidden: true, created_at: T0 },
      { id: 3, receiver_id: 2, giver_id: 4, badge_type: 'leader', hidden: false, created_at: T0 },
    ]
    expect(profile(db, 1, 2).stats).toEqual({ connection_count: 2, exchange_count: 2, badge_count: 2 })
  })

  it('badges 依 BADGE_TYPES 順序、只列 count>0；given_by_me 含被隱藏的', () => {
    const db = sampleDb()
    db.badges = [
      { id: 1, receiver_id: 2, giver_id: 3, badge_type: 'leader', hidden: false, created_at: T0 },
      { id: 2, receiver_id: 2, giver_id: 1, badge_type: 'explainer', hidden: true, created_at: T0 },
      { id: 3, receiver_id: 2, giver_id: 4, badge_type: 'helpful', hidden: false, created_at: T0 },
    ]
    const p = profile(db, 1, 2)
    // explainer 只有隱藏的一筆 → count 0 不列出；helpful 排在 leader 之前（BADGE_TYPES 順序）
    expect(p.badges).toEqual([
      { badge_type: 'helpful', label: BADGE_META.helpful.label, count: 1, given_by_me: false },
      { badge_type: 'leader', label: BADGE_META.leader.label, count: 1, given_by_me: false },
    ])
    // viewer 4 沒送過任何 badge → given_by_me 皆為 false（helpful 是 4 送的，故為 true）
    expect(profile(db, 4, 2).badges.map((b) => [b.badge_type, b.given_by_me])).toEqual([
      ['helpful', true],
      ['leader', false],
    ])
    // viewer 3 送過 leader
    expect(profile(db, 3, 2).badges.find((b) => b.badge_type === 'leader')?.given_by_me).toBe(true)
  })

  it('connection：待回應邀請 id、已連結的 connection_id 與 purpose', () => {
    const db = sampleDb()
    db.invitations.push(invRow(7, 1, 3))
    db.invitations.push(invRow(8, 4, 1))
    db.connections.push(connRow(5, 1, 2, 9))
    const p2 = profile(db, 1, 2)
    expect(p2.connection).toEqual({ status: 'connected', invitation_id: null, connection_id: 5, purpose: 'course' })
    const p3 = profile(db, 1, 3)
    expect(p3.connection).toEqual({ status: 'pending_sent', invitation_id: 7, connection_id: null, purpose: null })
    const p4 = profile(db, 1, 4)
    expect(p4.connection.status).toBe('pending_received')
    expect(p4.connection.invitation_id).toBe(8)
  })

  it('is_blocked_by_me 只看我封鎖對方（單向）', () => {
    const db = sampleDb()
    db.blocks.push({ id: 1, blocker_id: 1, blocked_id: 2, created_at: T0 })
    expect(profile(db, 1, 2).is_blocked_by_me).toBe(true)
    expect(profile(db, 2, 1).is_blocked_by_me).toBe(false)
  })
})

describe('myBadge / invitation / connection / message', () => {
  it('myBadge 帶出 label、giver 與 hidden', () => {
    const db = sampleDb()
    const row: BadgeRow = { id: 4, receiver_id: 1, giver_id: 2, badge_type: 'creative', hidden: true, created_at: T0 }
    expect(myBadge(db, row)).toEqual({
      id: 4,
      badge_type: 'creative',
      label: BADGE_META.creative.label,
      giver: expect.objectContaining({ id: 2, nickname: '小明' }),
      created_at: T0,
      hidden: true,
    })
  })

  it('invitation 帶出 sender／receiver 的 UserSummary', () => {
    const db = sampleDb()
    const inv = invitation(db, invRow(3, 1, 2, { post_id: 5, status: 'accepted', responded_at: T0 }))
    expect(inv.sender.id).toBe(1)
    expect(inv.receiver).toMatchObject({ id: 2, nickname: '小明' })
    expect(inv).toMatchObject({ id: 3, purpose: 'skill', message: '一起練習吧', status: 'accepted', post_id: 5, responded_at: T0 })
  })

  it('connection 的 user 是 meId 以外的另一方（不論 a、b 誰小）', () => {
    const db = sampleDb()
    expect(connection(db, connRow(1, 1, 2), 1).user.id).toBe(2)
    expect(connection(db, connRow(1, 1, 2), 2).user.id).toBe(1)
    expect(connection(db, connRow(1, 1, 2), 2)).toMatchObject({ id: 1, purpose: 'course', created_at: T0 })
  })

  it('message 欄位逐一對應', () => {
    expect(message(msgRow(6, 1, 2, T0, T0))).toEqual({
      id: 6,
      sender_id: 1,
      receiver_id: 2,
      body: '訊息6',
      created_at: T0,
      read_at: T0,
    })
  })
})

describe('conversations / unreadTotal', () => {
  it('依最後一則訊息新→舊排序，unread_count 只算對方傳給我且未讀', () => {
    const db = sampleDb()
    db.connections.push(connRow(1, 1, 2), connRow(2, 1, 3))
    db.messages = [
      msgRow(1, 2, 1, '2026-12-01T09:00:00'), // 2→1 未讀
      msgRow(2, 2, 1, '2026-12-01T09:30:00'), // 2→1 未讀
      msgRow(3, 1, 2, '2026-12-01T09:45:00', '2026-12-01T09:50:00'), // 我→2 已讀（不算我的未讀）
      msgRow(4, 3, 1, '2026-12-01T08:00:00', '2026-12-01T08:10:00'), // 3→1 已讀
    ]
    const list = conversations(db, 1)
    expect(list.map((c) => c.peer.id)).toEqual([2, 3])
    expect(list[0].last_message.id).toBe(3)
    expect(list[0].unread_count).toBe(2)
    expect(list[1].unread_count).toBe(0)
    expect(list[0].can_send).toBe(true)
    expect(unreadTotal(db, 1)).toBe(2)
  })

  it('已連結且未封鎖才能傳送；對方封鎖我或我封鎖對方時 can_send=false 但仍列出', () => {
    const db = sampleDb()
    db.connections.push(connRow(1, 1, 2))
    db.messages = [msgRow(1, 2, 1, T0), msgRow(2, 4, 1, '2026-12-01T11:00:00')]
    db.blocks.push({ id: 1, blocker_id: 2, blocked_id: 1, created_at: T0 })
    const list = conversations(db, 1)
    const blocked = list.find((c) => c.peer.id === 2)
    expect(blocked).toBeDefined()
    expect(blocked!.can_send).toBe(false)
    // user 4 沒有連結 → 不能傳送
    expect(list.find((c) => c.peer.id === 4)!.can_send).toBe(false)
  })

  it('同時間的訊息依 id 遞減決定最後一則與排序', () => {
    const db = sampleDb()
    db.connections.push(connRow(1, 1, 2), connRow(2, 1, 3))
    db.messages = [msgRow(10, 2, 1, T0), msgRow(11, 3, 1, T0)]
    expect(conversations(db, 1).map((c) => c.peer.id)).toEqual([3, 2])
  })

  it('沒有任何訊息時回傳空陣列', () => {
    expect(conversations(sampleDb(), 1)).toEqual([])
    expect(unreadTotal(sampleDb(), 1)).toBe(0)
  })
})

describe('不修改 db', () => {
  it('所有 serializer 呼叫前後 db 內容相同', () => {
    const db = sampleDb()
    db.connections.push(connRow(1, 1, 2, 1))
    db.invitations.push(invRow(1, 1, 3))
    db.badges.push({ id: 1, receiver_id: 2, giver_id: 1, badge_type: 'leader', hidden: false, created_at: T0 })
    db.messages.push(msgRow(1, 2, 1, T0))
    db.blocks.push({ id: 1, blocker_id: 1, blocked_id: 4, created_at: T0 })
    const before = JSON.stringify(db)

    me(db, 1)
    matchProfile(db, 2)
    userCard(db, 1, 2, makeFallbackMatch())
    profile(db, 1, 2)
    conversations(db, 1)
    unreadTotal(db, 1)

    expect(JSON.stringify(db)).toBe(before)
  })
})
