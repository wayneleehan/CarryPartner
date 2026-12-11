import { describe, expect, it } from 'vitest'
import { emptyDb } from '../db'
import { isCommitment } from '../logic/conflicts'
import type {
  CommunityMemberRow,
  CommunityRow,
  EventRow,
  MockDb,
  PostRow,
  UserRow,
} from '../schema'
import {
  calendarItemsFor,
  canViewCommunityContent,
  communityDetail,
  communitySummary,
  comments,
  counters,
  eventDetail,
  eventSummary,
  exchangeRecord,
  goal,
  postDetail,
  postSummary,
} from './content'

const T0 = '2026-12-01T00:00:00'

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
    created_at: T0,
    updated_at: T0,
    ...extra,
  }
}

function postRow(id: number, authorId: number, extra: Partial<PostRow> = {}): PostRow {
  return {
    id,
    author_id: authorId,
    category: 'course',
    subcategory: '程式設計',
    title: `貼文 ${id}`,
    body: '內容',
    need_type: null,
    mode: 'online',
    time_slots: ['weekday_night'],
    headcount: null,
    image_url: null,
    recruit_status: null,
    created_at: '2026-12-02T10:00:00',
    updated_at: '2026-12-02T10:00:00',
    ...extra,
  }
}

function communityRow(id: number, creatorId: number, extra: Partial<CommunityRow> = {}): CommunityRow {
  return {
    id,
    name: `社群 ${id}`,
    avatar_url: null,
    category: 'course',
    description: '一起讀書的社群',
    goal_text: '期末全部通過',
    max_members: 10,
    visibility: 'public',
    invite_code: `CODE${id}`,
    creator_id: creatorId,
    created_at: T0,
    updated_at: T0,
    ...extra,
  }
}

function memberRow(id: number, communityId: number, userId: number, role: CommunityMemberRow['role'], joinedAt = T0): CommunityMemberRow {
  return { id, community_id: communityId, user_id: userId, role, joined_at: joinedAt }
}

function eventRow(id: number, hostId: number, extra: Partial<EventRow> = {}): EventRow {
  return {
    id,
    community_id: null,
    host_id: hostId,
    title: `活動 ${id}`,
    description: '活動說明',
    event_type: 'study',
    start_at: '2099-01-10T19:00:00',
    end_at: '2099-01-10T21:00:00',
    location: '圖書館',
    online_url: '',
    cover_url: null,
    capacity: null,
    rsvp_deadline: null,
    status: 'active',
    created_at: T0,
    updated_at: T0,
    ...extra,
  }
}

/** 基本資料：使用者 1–4、標籤 1、社群 1（1 owner、2 admin、3 member）。 */
function baseDb(): MockDb {
  const db = emptyDb()
  db.users.push(userRow(1), userRow(2), userRow(3), userRow(4, { nickname: 'Four' }))
  db.tags.push({
    id: 1,
    name: '微積分',
    name_key: '微積分',
    category: 'course',
    is_preset: true,
    created_by: null,
    created_at: T0,
  })
  db.communities.push(communityRow(1, 1))
  db.community_members.push(
    memberRow(1, 1, 1, 'owner', '2026-12-01T00:00:00'),
    memberRow(2, 1, 2, 'admin', '2026-12-01T01:00:00'),
    memberRow(3, 1, 3, 'member', '2026-12-01T02:00:00'),
  )
  return db
}

describe('postSummary / postDetail', () => {
  it('computes counts, liked_by_me, saved_by_me and tags from the db', () => {
    const db = baseDb()
    db.posts.push(postRow(1, 2))
    db.post_tags.push({ post_id: 1, tag_id: 1 })
    db.post_likes.push({ post_id: 1, user_id: 1, created_at: T0 }, { post_id: 1, user_id: 3, created_at: T0 })
    db.post_comments.push(
      { id: 1, post_id: 1, author_id: 3, parent_id: null, body: 'a', created_at: T0 },
      { id: 2, post_id: 1, author_id: 1, parent_id: 1, body: 'b', created_at: T0 },
    )
    db.saved_posts.push({ user_id: 1, post_id: 1, created_at: T0 })

    const s = postSummary(db, 1, db.posts[0])
    expect(s.author.nickname).toBe('U2')
    expect(s.like_count).toBe(2)
    expect(s.comment_count).toBe(2)
    expect(s.liked_by_me).toBe(true)
    expect(s.saved_by_me).toBe(true)
    expect(s.tags).toEqual([{ id: 1, name: '微積分', category: 'course' }])
    expect(s.time_slots).toEqual(['weekday_night'])

    const other = postSummary(db, 4, db.posts[0])
    expect(other.liked_by_me).toBe(false)
    expect(other.saved_by_me).toBe(false)
  })

  it('excerpt strips newlines and truncates to 120 chars with an ellipsis', () => {
    const db = baseDb()
    const body = `${'甲'.repeat(60)}\n${'乙'.repeat(70)}`
    db.posts.push(postRow(1, 2, { body }))
    const s = postSummary(db, 1, db.posts[0])
    expect(s.excerpt).toBe(`${'甲'.repeat(60)}${'乙'.repeat(60)}…`)
    expect(Array.from(s.excerpt)).toHaveLength(121)
  })

  it('excerpt is not truncated when body is 120 chars or fewer', () => {
    const db = baseDb()
    db.posts.push(postRow(1, 2, { body: 'x'.repeat(120) }))
    expect(postSummary(db, 1, db.posts[0]).excerpt).toBe('x'.repeat(120))
  })

  it('postDetail adds body and updated_at', () => {
    const db = baseDb()
    db.posts.push(postRow(1, 2, { body: '完整內容', updated_at: '2026-12-03T09:00:00' }))
    const d = postDetail(db, 1, db.posts[0])
    expect(d.body).toBe('完整內容')
    expect(d.updated_at).toBe('2026-12-03T09:00:00')
  })
})

describe('comments', () => {
  it('builds a one-level reply tree, ordered old→new', () => {
    const db = baseDb()
    db.posts.push(postRow(1, 2))
    db.post_comments.push(
      { id: 3, post_id: 1, author_id: 3, parent_id: null, body: '第二則頂層', created_at: '2026-12-02T12:00:00' },
      { id: 1, post_id: 1, author_id: 1, parent_id: null, body: '第一則頂層', created_at: '2026-12-02T10:00:00' },
      { id: 5, post_id: 1, author_id: 2, parent_id: 1, body: '回覆二', created_at: '2026-12-02T11:30:00' },
      { id: 4, post_id: 1, author_id: 3, parent_id: 1, body: '回覆一', created_at: '2026-12-02T11:00:00' },
    )
    const tree = comments(db, 1)
    expect(tree.map((c) => c.id)).toEqual([1, 3])
    expect(tree[0].replies.map((r) => r.id)).toEqual([4, 5])
    expect(tree[0].replies[0].replies).toEqual([])
    expect(tree[0].replies[0].parent_id).toBe(1)
    expect(tree[1].replies).toEqual([])
    expect(tree[0].author.nickname).toBe('U1')
  })

  it('returns an empty array for a post without comments', () => {
    const db = baseDb()
    db.posts.push(postRow(1, 2))
    expect(comments(db, 1)).toEqual([])
  })
})

describe('communitySummary / communityDetail', () => {
  it('computes member_count, member_preview (owner first), my_role and my_request_status', () => {
    const db = baseDb()
    db.community_join_requests.push({
      id: 1,
      community_id: 1,
      user_id: 4,
      direction: 'request',
      invited_by: null,
      message: '想加入',
      status: 'pending',
      created_at: T0,
      resolved_at: null,
      resolved_by: null,
    })
    const s = communitySummary(db, 4, db.communities[0])
    expect(s.member_count).toBe(3)
    expect(s.member_preview.map((u) => u.id)).toEqual([1, 2, 3])
    expect(s.my_role).toBeNull()
    expect(s.my_request_status).toBe('pending')
    expect(s.tags).toEqual([])

    const mine = communitySummary(db, 3, db.communities[0])
    expect(mine.my_role).toBe('member')
    expect(mine.my_request_status).toBeNull()
  })

  it('member_preview is capped at 5 entries', () => {
    const db = baseDb()
    for (let i = 4; i <= 8; i++) {
      db.users.push(userRow(i + 10))
      db.community_members.push(memberRow(10 + i, 1, i + 10, 'member', `2026-12-02T0${i - 3}:00:00`))
    }
    const s = communitySummary(db, 1, db.communities[0])
    expect(s.member_count).toBe(8)
    expect(s.member_preview).toHaveLength(5)
    expect(s.member_preview[0].id).toBe(1)
  })

  it('invite_code is visible only to owner/admin; has_pending_invite reflects pending invites', () => {
    const db = baseDb()
    db.community_join_requests.push({
      id: 2,
      community_id: 1,
      user_id: 4,
      direction: 'invite',
      invited_by: 1,
      message: '',
      status: 'pending',
      created_at: T0,
      resolved_at: null,
      resolved_by: null,
    })
    expect(communityDetail(db, 1, db.communities[0]).invite_code).toBe('CODE1')
    expect(communityDetail(db, 2, db.communities[0]).invite_code).toBe('CODE1')
    expect(communityDetail(db, 3, db.communities[0]).invite_code).toBeNull()
    expect(communityDetail(db, 4, db.communities[0]).invite_code).toBeNull()
    expect(communityDetail(db, 4, db.communities[0]).has_pending_invite).toBe(true)
    expect(communityDetail(db, 3, db.communities[0]).has_pending_invite).toBe(false)
    expect(communityDetail(db, 3, db.communities[0]).creator.id).toBe(1)
  })

  it('canViewCommunityContent: public → everyone, private → members only', () => {
    const db = baseDb()
    expect(canViewCommunityContent(db, 4, 1)).toBe(true)
    db.communities[0].visibility = 'private'
    expect(canViewCommunityContent(db, 4, 1)).toBe(false)
    expect(canViewCommunityContent(db, 3, 1)).toBe(true)
    expect(canViewCommunityContent(db, 3, 999)).toBe(false)
  })
})

describe('goal', () => {
  it('progress 0.5 with 2 members, 2 items and 2 completions; my_progress from my own completions', () => {
    const db = baseDb()
    db.community_goals.push({
      id: 1,
      community_id: 1,
      title: '期中準備',
      description: '',
      due_date: null,
      created_by: 1,
      created_at: T0,
    })
    db.goal_items.push(
      { id: 1, goal_id: 1, title: '第一章', position: 0 },
      { id: 2, goal_id: 1, title: '第二章', position: 1 },
    )
    db.goal_item_completions.push(
      { item_id: 1, user_id: 1, completed_at: T0 },
      { item_id: 1, user_id: 3, completed_at: T0 },
    )
    // 讓社群只剩 user 1、3 兩位成員（member_count=2）
    db.community_members = db.community_members.filter((m) => m.user_id !== 2)

    const g = goal(db, 1, 1)
    expect(g.member_count).toBe(2)
    expect(g.items.map((i) => i.completed_count)).toEqual([2, 0])
    expect(g.items[0].completed_by_me).toBe(true)
    expect(g.items[1].completed_by_me).toBe(false)
    expect(g.progress).toBe(0.5)
    expect(g.my_progress).toBe(0.5)
    expect(g.created_by.id).toBe(1)
  })

  it('completions by users who left the community are not counted', () => {
    const db = baseDb()
    db.community_goals.push({ id: 1, community_id: 1, title: 'g', description: '', due_date: null, created_by: 1, created_at: T0 })
    db.goal_items.push({ id: 1, goal_id: 1, title: 'i', position: 0 })
    db.goal_item_completions.push(
      { item_id: 1, user_id: 1, completed_at: T0 },
      { item_id: 1, user_id: 4, completed_at: T0 }, // user 4 不是成員
    )
    const g = goal(db, 3, 1)
    expect(g.items[0].completed_count).toBe(1)
    expect(g.progress).toBe(0.333)
  })

  it('no items → progress 0 and my_progress 0', () => {
    const db = baseDb()
    db.community_goals.push({ id: 1, community_id: 1, title: 'g', description: '', due_date: null, created_by: 1, created_at: T0 })
    const g = goal(db, 1, 1)
    expect(g.progress).toBe(0)
    expect(g.my_progress).toBe(0)
    expect(g.items).toEqual([])
  })
})

describe('eventSummary / eventDetail', () => {
  it('full event: is_full true, remaining 0; host counts as going; going_preview host first', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1, { capacity: 2 }))
    db.event_rsvps.push(
      { event_id: 1, user_id: 1, status: 'going', updated_at: T0 },
      { event_id: 1, user_id: 3, status: 'going', updated_at: '2026-12-02T09:00:00' },
    )
    const s = eventSummary(db, 4, db.events[0])
    expect(s.going_count).toBe(2)
    expect(s.remaining).toBe(0)
    expect(s.is_full).toBe(true)
    expect(s.rsvp_open).toBe(true)
    expect(s.my_rsvp).toBeNull()
    expect(s.going_preview.map((u) => u.id)).toEqual([1, 3])
    expect(s.host.id).toBe(1)
    expect(s.community).toBeNull()
  })

  it('maybe does not count toward capacity; my_rsvp reflects my status', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1, { capacity: 2 }))
    db.event_rsvps.push({ event_id: 1, user_id: 3, status: 'maybe', updated_at: T0 })
    const d = eventDetail(db, 3, db.events[0])
    expect(d.going_count).toBe(1)
    expect(d.is_full).toBe(false)
    expect(d.remaining).toBe(1)
    expect(d.my_rsvp).toBe('maybe')
    expect(d.attendees_maybe.map((u) => u.id)).toEqual([3])
    expect(d.attendees_going.map((u) => u.id)).toEqual([1])
    expect(d.can_edit).toBe(false)
  })

  it('capacity null → remaining null and not full', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1))
    const s = eventSummary(db, 1, db.events[0])
    expect(s.remaining).toBeNull()
    expect(s.is_full).toBe(false)
  })

  it('rsvp_open is false when the event has already started (past start_at)', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1, { start_at: '2000-01-10T19:00:00', end_at: '2000-01-10T21:00:00' }))
    expect(eventSummary(db, 1, db.events[0]).rsvp_open).toBe(false)
  })

  it('rsvp_open is false after rsvp_deadline and false for cancelled events', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1, { rsvp_deadline: '2000-01-01T00:00:00' }))
    db.events.push(eventRow(2, 1, { status: 'cancelled' }))
    expect(eventSummary(db, 1, db.events[0]).rsvp_open).toBe(false)
    expect(eventSummary(db, 1, db.events[1]).rsvp_open).toBe(false)
  })

  it('can_edit is true for the host and for the community owner/admin', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 4, { community_id: 1 }))
    expect(eventDetail(db, 4, db.events[0]).can_edit).toBe(true)
    expect(eventDetail(db, 2, db.events[0]).can_edit).toBe(true)
    expect(eventDetail(db, 3, db.events[0]).can_edit).toBe(false)
    expect(eventDetail(db, 1, db.events[0]).can_edit).toBe(true)
  })

  it('host without an rsvp row is still counted as going', () => {
    const db = baseDb()
    db.events.push(eventRow(1, 1))
    const s = eventSummary(db, 1, db.events[0])
    expect(s.going_count).toBe(1)
    expect(s.my_rsvp).toBe('going')
  })
})

describe('calendarItemsFor', () => {
  it('includes hosted and going/maybe active events plus my entries; maybe is not a commitment', () => {
    const db = baseDb()
    db.events.push(
      eventRow(1, 3, { start_at: '2099-01-10T10:00:00', end_at: '2099-01-10T11:00:00' }), // 我主辦
      eventRow(2, 2, { start_at: '2099-01-11T10:00:00', end_at: '2099-01-11T11:00:00' }), // 我 maybe
      eventRow(3, 2, { start_at: '2099-01-12T10:00:00', end_at: '2099-01-12T11:00:00' }), // 我 not_going
      eventRow(4, 2, { start_at: '2099-01-13T10:00:00', end_at: '2099-01-13T11:00:00', status: 'cancelled' }),
    )
    db.event_rsvps.push(
      { event_id: 2, user_id: 3, status: 'maybe', updated_at: T0 },
      { event_id: 3, user_id: 3, status: 'not_going', updated_at: T0 },
      { event_id: 4, user_id: 3, status: 'going', updated_at: T0 },
    )
    db.calendar_entries.push({
      id: 1,
      user_id: 3,
      title: '自習',
      kind: 'study',
      start_at: '2099-01-09T09:00:00',
      end_at: '2099-01-09T10:00:00',
      location: '',
      note: '',
      partner_id: null,
      created_at: T0,
    })

    const items = calendarItemsFor(db, 3)
    expect(items.map((i) => `${i.source}:${i.id}`)).toEqual(['entry:1', 'event:1', 'event:2'])
    const maybe = items.find((i) => i.source === 'event' && i.id === 2)!
    expect(maybe.rsvp_status).toBe('maybe')
    expect(isCommitment(maybe)).toBe(false)
    const hosted = items.find((i) => i.source === 'event' && i.id === 1)!
    expect(hosted.is_host).toBe(true)
    expect(isCommitment(hosted)).toBe(true)
    expect(items[0].kind).toBe('study')
  })
})

describe('exchangeRecord', () => {
  it('partner is the other party from my point of view', () => {
    const db = baseDb()
    db.exchange_records.push(
      { id: 1, user_id: 3, partner_id: 4, event_id: null, title: '我記的', happened_at: T0, note: '', created_at: T0 },
      { id: 2, user_id: 4, partner_id: 3, event_id: null, title: '別人記的', happened_at: T0, note: '', created_at: T0 },
    )
    const mine = exchangeRecord(db, 3, db.exchange_records[0])
    expect(mine.recorded_by_me).toBe(true)
    expect(mine.partner?.id).toBe(4)

    const theirs = exchangeRecord(db, 3, db.exchange_records[1])
    expect(theirs.recorded_by_me).toBe(false)
    expect(theirs.partner?.id).toBe(4)
  })

  it('event is {id,title} when event_id is set', () => {
    const db = baseDb()
    db.events.push(eventRow(7, 1, { title: '讀書會' }))
    db.exchange_records.push({ id: 1, user_id: 3, partner_id: null, event_id: 7, title: 't', happened_at: T0, note: '', created_at: T0 })
    const r = exchangeRecord(db, 3, db.exchange_records[0])
    expect(r.event).toEqual({ id: 7, title: '讀書會' })
    expect(r.partner).toBeNull()
  })
})

describe('counters', () => {
  it('counts unread messages, pending invitations, pending community invites and pending join requests', () => {
    const db = baseDb()
    db.messages.push(
      { id: 1, sender_id: 2, receiver_id: 1, body: 'a', created_at: T0, read_at: null },
      { id: 2, sender_id: 3, receiver_id: 1, body: 'b', created_at: T0, read_at: T0 },
      { id: 3, sender_id: 1, receiver_id: 2, body: 'c', created_at: T0, read_at: null },
    )
    db.invitations.push({
      id: 1,
      sender_id: 4,
      receiver_id: 1,
      purpose: 'course',
      message: '',
      status: 'pending',
      post_id: null,
      created_at: T0,
      responded_at: null,
    })
    db.community_join_requests.push(
      { id: 1, community_id: 1, user_id: 1, direction: 'invite', invited_by: 2, message: '', status: 'pending', created_at: T0, resolved_at: null, resolved_by: null },
      { id: 2, community_id: 1, user_id: 4, direction: 'request', invited_by: null, message: '', status: 'pending', created_at: T0, resolved_at: null, resolved_by: null },
      { id: 3, community_id: 1, user_id: 3, direction: 'request', invited_by: null, message: '', status: 'pending', created_at: T0, resolved_at: null, resolved_by: null },
    )
    expect(counters(db, 1)).toEqual({
      unread_messages: 1,
      pending_invitations: 1,
      pending_community_invites: 1,
      pending_join_requests: 2,
    })
    // 一般成員看不到待審核數
    expect(counters(db, 3).pending_join_requests).toBe(0)
  })
})
