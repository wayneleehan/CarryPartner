// Mock 整合測試（spec §12.9.8、§13.3、§13.4；plan F43）。
// 第一部分：透過 handler 檢查 §12.9.8 的每一項展示狀態。
// 第二部分：整份 seed 的資料完整性（外鍵、唯一鍵、衍生欄位、社群與活動的不變量）。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/errors'
import type { CalendarItem, Conversation, Invitation, PostSummary, Profile } from '@/api/types'
import { at, todayTaipei } from './clock'
import { getDb, TABLE_NAMES } from './db'
import { useMockSession } from './testing'
import { C, DEMO_PASSWORD, E, U } from './ids'
import type { MockDb, TableName } from './schema'
import { authMock } from './handlers/auth'
import { calendarMock } from './handlers/calendar'
import { communitiesMock } from './handlers/communities'
import { communityContentMock } from './handlers/communityContent'
import { discoverMock } from './handlers/discover'
import { eventsMock } from './handlers/events'
import { invitationsMock } from './handlers/invitations'
import { messagesMock } from './handlers/messages'
import { postsMock } from './handlers/posts'
import { usersMock } from './handlers/users'

// ---------- helpers ----------

async function catchError(p: Promise<unknown>): Promise<unknown> {
  try {
    await p
  } catch (err) {
    return err
  }
  throw new Error('expected rejection')
}

function expectApiError(err: unknown, status: number, code: string): void {
  expect(err).toBeInstanceOf(ApiError)
  expect((err as ApiError).status).toBe(status)
  expect((err as ApiError).code).toBe(code)
}

/** 今天（台北）往後 n 天的日期字串 YYYY-MM-DD。 */
function dayStr(n: number): string {
  return at(n, '00:00').slice(0, 10)
}

function overlaps(a: CalendarItem, b: CalendarItem): boolean {
  return a.start_at < b.end_at && b.start_at < a.end_at
}

beforeEach(() => {
  useMockSession()
})

afterEach(() => {
  vi.useRealTimers()
})

// ---------- §12.9.8 帳號 ----------

describe('§12.9.8 帳號', () => {
  it('demo／demo1234 可登入，token 為 mock:<id>', async () => {
    const out = await authMock.login({ login: 'demo', password: DEMO_PASSWORD })
    expect(out.user.username).toBe('demo')
    expect(out.user.id).toBe(U.demo)
    expect(out.access_token).toBe(`mock:${U.demo}`)
  })

  it('密碼錯誤 → 401 invalid_credentials', async () => {
    const err = await catchError(authMock.login({ login: 'demo', password: 'wrong-pass1' }))
    expectApiError(err, 401, 'invalid_credentials')
  })

  it('改密碼：舊密碼錯 → 400 wrong_password；正確則新密碼可登入', async () => {
    const err = await catchError(
      authMock.changePassword({ current_password: 'nope1234', new_password: 'newpass123' }),
    )
    expectApiError(err, 400, 'wrong_password')

    await authMock.changePassword({ current_password: DEMO_PASSWORD, new_password: 'newpass123' })
    const out = await authMock.login({ login: 'demo', password: 'newpass123' })
    expect(out.user.id).toBe(U.demo)
  })

  it('註冊後 profile_completed 為 false（進入 onboarding）', async () => {
    const out = await authMock.register({
      username: 'newbie01',
      email: 'newbie01@example.com',
      password: 'abcd1234',
      nickname: '新同學',
    })
    expect(out.user.profile_completed).toBe(false)
    expect(out.user.username).toBe('newbie01')
  })
})

// ---------- §12.9.8 探索與人物 ----------

describe('§12.9.8 探索與人物', () => {
  it('推薦人物至少 3 位 two_way=true，且包含柏宇、品妤、子晴，推薦原因非空', async () => {
    const recs = await discoverMock.getRecommendations(10)
    const twoWay = recs.filter((r) => r.match?.two_way === true)
    expect(twoWay.length).toBeGreaterThanOrEqual(3)
    const ids = twoWay.map((r) => r.id)
    expect(ids).toEqual(expect.arrayContaining([U.boyu, U.pinyu, U.ziqing]))
    for (const r of twoWay) {
      expect(r.match?.reasons.length, `user ${r.id} reasons`).toBeGreaterThan(0)
    }
  })

  it('五個主題的人數與貼文數都 > 0', async () => {
    const stats = await discoverMock.getTopicStats()
    const topics = stats.map((s) => s.topic).sort()
    expect(topics).toEqual(['course', 'interest', 'language', 'project', 'skill'])
    for (const s of stats) {
      expect(s.people_count, `${s.topic} people`).toBeGreaterThan(0)
      expect(s.post_count, `${s.topic} posts`).toBeGreaterThan(0)
    }
  })

  it('人物篩選會改變結果（topic、grade、排序）', async () => {
    const all = await discoverMock.searchPeople({ page: 1, page_size: 50 })
    const language = await discoverMock.searchPeople({ topic: 'language', page: 1, page_size: 50 })
    expect(language.total).toBeGreaterThan(0)
    expect(language.total).toBeLessThan(all.total)

    const junior = await discoverMock.searchPeople({ grade: '大三', page: 1, page_size: 50 })
    expect(junior.total).toBeGreaterThan(0)
    expect(junior.items.every((u) => u.grade === '大三')).toBe(true)

    const newest = await discoverMock.searchPeople({ sort: 'newest', page: 1, page_size: 50 })
    const ids = newest.items.map((u) => u.id)
    const byMatch = await discoverMock.searchPeople({ sort: 'match', page: 1, page_size: 50 })
    expect(ids).not.toEqual(byMatch.items.map((u) => u.id))
  })

  it('全站搜尋 q=日文 同時有人物與貼文結果', async () => {
    const res = await discoverMock.searchAll({ q: '日文' })
    expect(res.people_total).toBeGreaterThan(0)
    expect(res.posts_total).toBeGreaterThan(0)
  })
})

// ---------- §12.9.8 Profile 與 badge ----------

describe('§12.9.8 Profile、連結狀態與 badge', () => {
  it('四種連結狀態都有對象：已連結 Yuki、對方已邀請 Kevin、我已邀請 冠廷、尚未往來 柏宇', async () => {
    expect((await usersMock.getProfile(U.yuki)).connection.status).toBe('connected')

    const kevin = await usersMock.getProfile(U.kevin)
    expect(kevin.connection.status).toBe('pending_received')
    expect(kevin.connection.invitation_id).not.toBeNull()

    const guanting = await usersMock.getProfile(U.guanting)
    expect(guanting.connection.status).toBe('pending_sent')
    expect(guanting.connection.invitation_id).not.toBeNull()

    expect((await usersMock.getProfile(U.boyu)).connection.status).toBe('none')
  })

  it('對未連結者送 badge → 403 not_connected', async () => {
    const err = await catchError(usersMock.giveBadge(U.boyu, { badge_type: 'helpful' }))
    expectApiError(err, 403, 'not_connected')
  })

  it('已連結者可送、可收回 badge', async () => {
    const profile: Profile = await usersMock.getProfile(U.yuki)
    const open = profile.badges.find((b) => !b.given_by_me)
    expect(open, 'Yuki 應有一種 demo 尚未送出的 badge').toBeDefined()
    const type = open!.badge_type

    const after = await usersMock.giveBadge(U.yuki, { badge_type: type })
    expect(after.find((b) => b.badge_type === type)?.given_by_me).toBe(true)

    await usersMock.withdrawBadge(U.yuki, type)
    const restored = await usersMock.getProfile(U.yuki)
    expect(restored.badges.find((b) => b.badge_type === type)?.given_by_me).toBe(false)
  })

  it('向 Kevin（已邀請我）送邀請 → 409 reverse_invitation_pending', async () => {
    const err = await catchError(
      invitationsMock.sendInvitation({
        receiver_id: U.kevin,
        purpose: 'course',
        message: '想一起讀書',
      }),
    )
    expectApiError(err, 409, 'reverse_invitation_pending')
  })

  it('demo badge 共 5 個，其中 1 個已隱藏且可恢復', async () => {
    const badges = await usersMock.listMyBadges()
    expect(badges).toHaveLength(5)
    const hidden = badges.filter((b) => b.hidden)
    expect(hidden).toHaveLength(1)

    await usersMock.restoreMyBadge(hidden[0].id)
    const after = await usersMock.listMyBadges()
    expect(after.filter((b) => b.hidden)).toHaveLength(0)
  })

  it('封鎖清單包含 浩宇（25）', async () => {
    const blocks = await usersMock.listBlocks()
    expect(blocks.map((u) => u.id)).toContain(U.haoyu)
  })
})

// ---------- §12.9.8 私訊與邀請 ----------

describe('§12.9.8 私訊與邀請', () => {
  it('未讀總數為 3', async () => {
    const out = await messagesMock.getUnreadCount()
    expect(out.total).toBe(3)
  })

  it('與 浩宇（25，已被 demo 封鎖）的對話 can_send=false', async () => {
    const convs: Conversation[] = await messagesMock.listConversations()
    const hy = convs.find((c) => c.peer.id === U.haoyu)
    expect(hy, '浩宇的對話應存在').toBeDefined()
    expect(hy!.can_send).toBe(false)
  })

  it('送出私訊後，Yuki 的腳本回覆會非同步出現在對話中', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sent = await messagesMock.sendMessage(U.yuki, { body: '明天見！' })
    await vi.advanceTimersByTimeAsync(5000)
    const page = await messagesMock.listMessages(U.yuki)
    const reply = page.items.find((m) => m.sender_id === U.yuki && m.id > sent.id)
    expect(reply, 'Yuki 應回覆').toBeDefined()
  })

  it('收到的待回覆邀請 2 筆、送出的待回覆邀請 1 筆', async () => {
    const received: Invitation[] = await invitationsMock.listInvitations({ box: 'received', status: 'pending' })
    const sent: Invitation[] = await invitationsMock.listInvitations({ box: 'sent', status: 'pending' })
    expect(received).toHaveLength(2)
    expect(sent).toHaveLength(1)
  })
})

// ---------- §12.9.8 論壇 ----------

describe('§12.9.8 論壇', () => {
  it('四個分類都有貼文，招募狀態 open／full／closed 三種都存在', async () => {
    for (const category of ['course', 'interest', 'language', 'recruit'] as const) {
      const page = await postsMock.listPosts({ category, page_size: 50 })
      expect(page.total, category).toBeGreaterThan(0)
    }
    const recruit = await postsMock.listPosts({ category: 'recruit', page_size: 50 })
    const statuses = new Set(recruit.items.map((p: PostSummary) => p.recruit_status))
    expect(statuses).toEqual(new Set(['open', 'full', 'closed']))
  })

  it('子分類篩選只回傳該子分類', async () => {
    const page = await postsMock.listPosts({ category: 'recruit', subcategory: '找讀書夥伴', page_size: 50 })
    expect(page.total).toBeGreaterThan(0)
    expect(page.items.every((p) => p.subcategory === '找讀書夥伴')).toBe(true)
  })

  it('demo 自己的貼文（P11）可編輯', async () => {
    const post = await postsMock.getPost(11)
    expect(post.author.id).toBe(U.demo)
    const updated = await postsMock.updatePost(11, { title: '統計學小考題型討論（更新）' })
    expect(updated.title).toBe('統計學小考題型討論（更新）')
  })

  it('按讚、收藏、留言與回覆都可運作', async () => {
    const liked = await postsMock.likePost(1)
    expect(liked.liked_by_me).toBe(true)
    const saved = await postsMock.savePost(1)
    expect(saved.saved).toBe(true)

    const parent = await postsMock.addComment(1, { body: '我也想參加' })
    const reply = await postsMock.addComment(1, { body: '一起來吧', parent_id: parent.id })
    expect(reply.parent_id).toBe(parent.id)
    const comments = await postsMock.listComments(1)
    const top = comments.find((c) => c.id === parent.id)
    expect(top?.replies.some((r) => r.id === reply.id)).toBe(true)
  })
})

// ---------- §12.9.8 社群 ----------

describe('§12.9.8 社群', () => {
  it('專題開發夥伴（6）：demo 是 admin，且有一筆待審核申請', async () => {
    const detail = await communitiesMock.getCommunity(C.project)
    expect(detail.my_role).toBe('admin')
    const requests = await communitiesMock.listJoinRequests(C.project)
    expect(requests.some((r) => r.status === 'pending')).toBe(true)
  })

  it('demo 有一筆社群邀請（初會期中衝刺讀書會，私密）', async () => {
    const invites = await communitiesMock.listMyCommunityInvites()
    expect(invites).toHaveLength(1)
    expect(invites[0].direction).toBe('invite')
    expect(invites[0].status).toBe('pending')
    expect(invites[0].community.id).toBe(C.accounting)

    const detail = await communitiesMock.getCommunity(C.accounting)
    expect(detail.visibility).toBe('private')
    expect(detail.my_role).toBeNull()
    expect(detail.has_pending_invite).toBe(true)
  })

  it('校園攝影同好會（2）已滿，加入 → 409 community_full', async () => {
    const detail = await communitiesMock.getCommunity(C.photo)
    expect(detail.member_count).toBe(detail.max_members)
    const err = await catchError(communitiesMock.joinCommunity(C.photo, {}))
    expectApiError(err, 409, 'community_full')
  })

  it('日文口說練習社（4）demo 非成員，可直接加入', async () => {
    const detail = await communitiesMock.getCommunity(C.japanese)
    expect(detail.my_role).toBeNull()
    const out = await communitiesMock.joinCommunity(C.japanese, {})
    expect(out.status).toBe('joined')
  })

  it('公告置頂、目標進度部分完成、社群聊天都有資料', async () => {
    // demo 是社群 1（member）、5（member）、6（admin）的成員；非成員讀取公告與目標會被拒絕
    const ids = [C.python, C.badminton, C.project]
    const announcementsByCommunity = await Promise.all(ids.map((id) => communityContentMock.listAnnouncements(id)))
    expect(announcementsByCommunity.flat().some((a) => a.is_pinned)).toBe(true)

    const goalsByCommunity = await Promise.all(ids.map((id) => communityContentMock.listGoals(id)))
    const partial = goalsByCommunity.flat().some((g) => g.progress > 0 && g.progress < 1)
    expect(partial).toBe(true)

    const chat = await communityContentMock.listCommunityMessages(C.python)
    expect(chat.items.length).toBeGreaterThan(0)
  })

  it('社群聊天發言後，同社群另一位成員會非同步回覆', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sent = await communityContentMock.sendCommunityMessage(C.python, { body: '大家好！' })
    await vi.advanceTimersByTimeAsync(5000)
    const page = await communityContentMock.listCommunityMessages(C.python)
    const reply = page.items.find((m) => m.id > sent.id && m.sender.id !== U.demo)
    expect(reply, '社群應有其他成員回覆').toBeDefined()
  })
})

// ---------- §12.9.8 活動 ----------

describe('§12.9.8 活動', () => {
  it('週末羽球雙打（E3）已額滿：is_full=true、remaining=0', async () => {
    const ev = await eventsMock.getEvent(E.badmintonDoubles)
    expect(ev.is_full).toBe(true)
    expect(ev.remaining).toBe(0)
    expect(ev.going_count).toBe(ev.capacity)
  })

  it('經濟學原理期中複習會（E6）報名已截止：rsvp_open=false', async () => {
    const ev = await eventsMock.getEvent(E.econReview)
    expect(ev.rsvp_open).toBe(false)
  })

  it('羽球友誼賽（E10）已取消，預設列表不含，include_cancelled 才會出現', async () => {
    const def = await eventsMock.listEvents({ scope: 'upcoming', page_size: 50 })
    expect(def.items.map((e) => e.id)).not.toContain(E.badmintonFriendly)

    const withCancelled = await eventsMock.listEvents({ scope: 'upcoming', include_cancelled: true, page_size: 50 })
    const cancelled = withCancelled.items.find((e) => e.id === E.badmintonFriendly)
    expect(cancelled?.status).toBe('cancelled')
  })

  it('額滿的 E3：報名 going → 409 event_full，maybe 仍可成功', async () => {
    const err = await catchError(eventsMock.rsvpEvent(E.badmintonDoubles, { status: 'going' }))
    expectApiError(err, 409, 'event_full')

    const out = await eventsMock.rsvpEvent(E.badmintonDoubles, { status: 'maybe' })
    expect(out.event.my_rsvp).toBe('maybe')
  })

  it('報名已截止的 E6 → 409 rsvp_closed', async () => {
    const err = await catchError(eventsMock.rsvpEvent(E.econReview, { status: 'going' }))
    expectApiError(err, 409, 'rsvp_closed')
  })

  it('報名 E4（華山外拍）going 時回傳與 C4 的時間衝突，且不包含活動本身', async () => {
    const out = await eventsMock.rsvpEvent(E.photoWalk, { status: 'going' })
    expect(out.conflicts.length).toBeGreaterThan(0)
    expect(out.conflicts.some((c) => c.source === 'entry' && c.title.includes('阿哲'))).toBe(true)
    expect(out.conflicts.some((c) => c.source === 'event' && c.id === E.photoWalk)).toBe(false)
  })

  it('私密社群（6）的活動 E5 對非成員宥辰 → 404 event_not_found', async () => {
    useMockSession(U.youchen)
    const err = await catchError(eventsMock.getEvent(E.projectBrainstorm))
    expectApiError(err, 404, 'event_not_found')
  })
})

// ---------- §12.9.8 行事曆、交流紀錄、計數 ----------

describe('§12.9.8 行事曆、交流紀錄與計數', () => {
  it('未來兩週行事曆中 E1、E2 重疊，且 C3（交流）也與它們重疊', async () => {
    const items = await calendarMock.getCalendar({ start: dayStr(0), end: dayStr(14) })
    const e1 = items.find((i) => i.source === 'event' && i.id === E.pyWorkshop)
    const e2 = items.find((i) => i.source === 'event' && i.id === E.jpCafe)
    const c3 = items.find((i) => i.source === 'entry' && i.kind === 'exchange' && i.partner?.id === U.yuki)
    expect(e1 && e2 && c3, 'E1、E2、C3 都應在範圍內').toBeTruthy()
    expect(overlaps(e1!, e2!)).toBe(true)
    expect(overlaps(c3!, e1!)).toBe(true)
    expect(overlaps(c3!, e2!)).toBe(true)
  })

  it('行事曆範圍超過 62 天 → 422 invalid_range', async () => {
    const err = await catchError(calendarMock.getCalendar({ start: dayStr(0), end: dayStr(70) }))
    expectApiError(err, 422, 'invalid_range')
  })

  it('新增與 E1 重疊的行程 → conflicts 含 E1', async () => {
    const out = await calendarMock.createCalendarEntry({
      title: '臨時讀書',
      kind: 'study',
      start_at: at(3, '19:30'),
      end_at: at(3, '20:30'),
    })
    expect(out.conflicts.some((c) => c.source === 'event' && c.id === E.pyWorkshop)).toBe(true)
  })

  it('交流紀錄 3 筆，且其中 X3 為別人記錄（recorded_by_me=false）', async () => {
    const records = await calendarMock.listExchanges()
    expect(records).toHaveLength(3)
    expect(records.some((r) => r.recorded_by_me === false)).toBe(true)
  })

  it('計數與 seed 一致：未讀 3、待回覆邀請 2、社群邀請 1、待審核申請 1', async () => {
    const counters = await calendarMock.getCounters()
    expect(counters).toEqual({
      unread_messages: 3,
      pending_invitations: 2,
      pending_community_invites: 1,
      pending_join_requests: 1,
    })
  })
})

// ---------- seed 資料完整性（spec §13.3） ----------

type Row = Record<string, unknown>

interface Fk {
  table: TableName
  column: string
  target: TableName
  nullable?: boolean
}

/** 外鍵清單（spec §4、§12.9.3）：涵蓋全部 29 張表。 */
const FKS: Fk[] = [
  { table: 'tags', column: 'created_by', target: 'users', nullable: true },
  { table: 'user_tags', column: 'user_id', target: 'users' },
  { table: 'user_tags', column: 'tag_id', target: 'tags' },
  { table: 'invitations', column: 'sender_id', target: 'users' },
  { table: 'invitations', column: 'receiver_id', target: 'users' },
  { table: 'invitations', column: 'post_id', target: 'posts', nullable: true },
  { table: 'connections', column: 'user_a_id', target: 'users' },
  { table: 'connections', column: 'user_b_id', target: 'users' },
  { table: 'connections', column: 'invitation_id', target: 'invitations', nullable: true },
  { table: 'messages', column: 'sender_id', target: 'users' },
  { table: 'messages', column: 'receiver_id', target: 'users' },
  { table: 'blocks', column: 'blocker_id', target: 'users' },
  { table: 'blocks', column: 'blocked_id', target: 'users' },
  { table: 'reports', column: 'reporter_id', target: 'users' },
  { table: 'reports', column: 'target_user_id', target: 'users' },
  { table: 'saved_users', column: 'user_id', target: 'users' },
  { table: 'saved_users', column: 'target_id', target: 'users' },
  { table: 'badges', column: 'receiver_id', target: 'users' },
  { table: 'badges', column: 'giver_id', target: 'users' },
  { table: 'posts', column: 'author_id', target: 'users' },
  { table: 'post_tags', column: 'post_id', target: 'posts' },
  { table: 'post_tags', column: 'tag_id', target: 'tags' },
  { table: 'post_likes', column: 'post_id', target: 'posts' },
  { table: 'post_likes', column: 'user_id', target: 'users' },
  { table: 'post_comments', column: 'post_id', target: 'posts' },
  { table: 'post_comments', column: 'author_id', target: 'users' },
  { table: 'post_comments', column: 'parent_id', target: 'post_comments', nullable: true },
  { table: 'saved_posts', column: 'user_id', target: 'users' },
  { table: 'saved_posts', column: 'post_id', target: 'posts' },
  { table: 'communities', column: 'creator_id', target: 'users' },
  { table: 'community_tags', column: 'community_id', target: 'communities' },
  { table: 'community_tags', column: 'tag_id', target: 'tags' },
  { table: 'community_members', column: 'community_id', target: 'communities' },
  { table: 'community_members', column: 'user_id', target: 'users' },
  { table: 'community_join_requests', column: 'community_id', target: 'communities' },
  { table: 'community_join_requests', column: 'user_id', target: 'users' },
  { table: 'community_join_requests', column: 'invited_by', target: 'users', nullable: true },
  { table: 'community_join_requests', column: 'resolved_by', target: 'users', nullable: true },
  { table: 'community_announcements', column: 'community_id', target: 'communities' },
  { table: 'community_announcements', column: 'author_id', target: 'users' },
  { table: 'community_messages', column: 'community_id', target: 'communities' },
  { table: 'community_messages', column: 'sender_id', target: 'users' },
  { table: 'community_goals', column: 'community_id', target: 'communities' },
  { table: 'community_goals', column: 'created_by', target: 'users' },
  { table: 'goal_items', column: 'goal_id', target: 'community_goals' },
  { table: 'goal_item_completions', column: 'item_id', target: 'goal_items' },
  { table: 'goal_item_completions', column: 'user_id', target: 'users' },
  { table: 'events', column: 'community_id', target: 'communities', nullable: true },
  { table: 'events', column: 'host_id', target: 'users' },
  { table: 'event_tags', column: 'event_id', target: 'events' },
  { table: 'event_tags', column: 'tag_id', target: 'tags' },
  { table: 'event_rsvps', column: 'event_id', target: 'events' },
  { table: 'event_rsvps', column: 'user_id', target: 'users' },
  { table: 'calendar_entries', column: 'user_id', target: 'users' },
  { table: 'calendar_entries', column: 'partner_id', target: 'users', nullable: true },
  { table: 'exchange_records', column: 'user_id', target: 'users' },
  { table: 'exchange_records', column: 'partner_id', target: 'users', nullable: true },
  { table: 'exchange_records', column: 'event_id', target: 'events', nullable: true },
]

/** 沒有任何外鍵欄位的表。 */
const NO_FK: TableName[] = ['users'].filter((t) => !FKS.some((f) => f.table === t)) as TableName[]

function rows(db: MockDb, table: TableName): Row[] {
  return db[table] as unknown as Row[]
}

describe('seed 完整性：結構（spec §12.9.3）', () => {
  it('29 張表都存在且為陣列', () => {
    const db = getDb()
    expect(TABLE_NAMES).toHaveLength(29)
    for (const t of TABLE_NAMES) {
      expect(Array.isArray(db[t]), t).toBe(true)
    }
  })

  it('外鍵清單涵蓋全部 29 張表（每張表都是外鍵來源或明確標示無外鍵）', () => {
    const covered = new Set<TableName>([...FKS.map((f) => f.table), ...NO_FK])
    const missing = TABLE_NAMES.filter((t) => !covered.has(t))
    expect(missing).toEqual([])
    expect(covered.size).toBe(29)
  })

  it('seq 大於每張表現有的最大 id（之後的新增不會撞號）', () => {
    const db = getDb()
    for (const t of TABLE_NAMES) {
      const ids = rows(db, t).map((r) => r.id).filter((v): v is number => typeof v === 'number')
      const max = ids.length ? Math.max(...ids) : 0
      expect(db.seq[t], t).toBeGreaterThan(max)
    }
  })

  it('衍生欄位不寫入 db（spec §12.9.3）', () => {
    const derived = [
      'going_count', 'remaining', 'is_full', 'rsvp_open', 'going_preview', 'progress',
      'my_progress', 'completed_count', 'member_count', 'member_preview', 'match',
      'connection_status', 'is_saved', 'is_liked', 'like_count', 'comment_count',
      'unread_count', 'can_send', 'stats', 'profile_completed',
    ]
    const db = getDb()
    const leaks: string[] = []
    for (const t of TABLE_NAMES) {
      for (const r of rows(db, t)) {
        for (const k of derived) if (k in r) leaks.push(`${t}.${k}`)
      }
    }
    expect([...new Set(leaks)]).toEqual([])
  })
})

describe('seed 完整性：外鍵', () => {
  it('所有外鍵都指向存在的列（可為空的欄位允許 null）', () => {
    const db = getDb()
    const violations: string[] = []
    for (const fk of FKS) {
      const targetIds = new Set(
        rows(db, fk.target).map((r) => r.id as number),
      )
      for (const r of rows(db, fk.table)) {
        const v = r[fk.column]
        if (v === null || v === undefined) {
          if (!fk.nullable) violations.push(`${fk.table}#${String(r.id ?? '?')}.${fk.column} 不可為空`)
          continue
        }
        if (!targetIds.has(v as number)) {
          violations.push(`${fk.table}#${String(r.id ?? '?')}.${fk.column}=${String(v)} 指向不存在的 ${fk.target}`)
        }
      }
    }
    expect(violations).toEqual([])
  })
})

describe('seed 完整性：唯一鍵', () => {
  const UNIQUE: Array<{ table: TableName; cols: string[] }> = [
    { table: 'users', cols: ['username'] },
    { table: 'users', cols: ['email'] },
    { table: 'tags', cols: ['category', 'name_key'] },
    { table: 'user_tags', cols: ['user_id', 'tag_id', 'kind'] },
    { table: 'connections', cols: ['user_a_id', 'user_b_id'] },
    { table: 'blocks', cols: ['blocker_id', 'blocked_id'] },
    { table: 'badges', cols: ['receiver_id', 'giver_id', 'badge_type'] },
    { table: 'communities', cols: ['invite_code'] },
    { table: 'community_members', cols: ['community_id', 'user_id'] },
    { table: 'saved_users', cols: ['user_id', 'target_id'] },
    { table: 'post_tags', cols: ['post_id', 'tag_id'] },
    { table: 'post_likes', cols: ['post_id', 'user_id'] },
    { table: 'saved_posts', cols: ['user_id', 'post_id'] },
    { table: 'community_tags', cols: ['community_id', 'tag_id'] },
    { table: 'goal_item_completions', cols: ['item_id', 'user_id'] },
    { table: 'event_tags', cols: ['event_id', 'tag_id'] },
    { table: 'event_rsvps', cols: ['event_id', 'user_id'] },
  ]

  it('每張表的 id 都不重複', () => {
    const db = getDb()
    const dupes: string[] = []
    for (const t of TABLE_NAMES) {
      const ids = rows(db, t).filter((r) => 'id' in r).map((r) => r.id)
      if (new Set(ids).size !== ids.length) dupes.push(t)
    }
    expect(dupes).toEqual([])
  })

  it('所有唯一鍵（含複合主鍵）都不重複', () => {
    const db = getDb()
    const dupes: string[] = []
    for (const u of UNIQUE) {
      const keys = rows(db, u.table).map((r) => u.cols.map((c) => String(r[c])).join('|'))
      if (new Set(keys).size !== keys.length) dupes.push(`${u.table}(${u.cols.join(',')})`)
    }
    expect(dupes).toEqual([])
  })
})

describe('seed 完整性：業務不變量', () => {
  it('connections 的 user_a_id < user_b_id', () => {
    const db = getDb()
    const bad = db.connections.filter((c) => !(c.user_a_id < c.user_b_id))
    expect(bad.map((c) => c.id)).toEqual([])
  })

  it('活動的結束時間晚於開始時間', () => {
    const db = getDb()
    const bad = db.events.filter((e) => !(e.end_at > e.start_at))
    expect(bad.map((e) => e.id)).toEqual([])
  })

  it('每個社群恰好一個 owner', () => {
    const db = getDb()
    const bad: string[] = []
    for (const c of db.communities) {
      const owners = db.community_members.filter((m) => m.community_id === c.id && m.role === 'owner')
      if (owners.length !== 1) bad.push(`community ${c.id} 有 ${owners.length} 位 owner`)
    }
    expect(bad).toEqual([])
  })

  it('going 人數不超過活動上限', () => {
    const db = getDb()
    const bad: string[] = []
    for (const e of db.events) {
      if (e.capacity === null) continue
      const going = db.event_rsvps.filter((r) => r.event_id === e.id && r.status === 'going').length
      if (going > e.capacity) bad.push(`event ${e.id}: going ${going} > capacity ${e.capacity}`)
    }
    expect(bad).toEqual([])
  })

  it('私密社群的聊天與 RSVP 只來自成員', () => {
    const db = getDb()
    const isMember = (communityId: number, userId: number) =>
      db.community_members.some((m) => m.community_id === communityId && m.user_id === userId)
    const privateIds = new Set(db.communities.filter((c) => c.visibility === 'private').map((c) => c.id))
    const bad: string[] = []
    for (const msg of db.community_messages) {
      if (privateIds.has(msg.community_id) && !isMember(msg.community_id, msg.sender_id)) {
        bad.push(`community_messages#${msg.id} sender ${msg.sender_id} 非社群 ${msg.community_id} 成員`)
      }
    }
    for (const ev of db.events) {
      if (ev.community_id === null || !privateIds.has(ev.community_id)) continue
      for (const r of db.event_rsvps.filter((x) => x.event_id === ev.id)) {
        if (!isMember(ev.community_id, r.user_id)) {
          bad.push(`event_rsvps(event ${ev.id}) user ${r.user_id} 非私密社群 ${ev.community_id} 成員`)
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('seed 的日期為今天（台北）', () => {
    expect(getDb().seeded_on).toBe(todayTaipei())
  })

  it('demo 密碼可登入（§13.4：所有人密碼 demo1234）', async () => {
    const out = await authMock.login({ login: 'yuki', password: DEMO_PASSWORD })
    expect(out.user.id).toBe(U.yuki)
  })
})
