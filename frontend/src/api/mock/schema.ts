// Mock 資料庫 row 型別（spec §12.9.3、§4）。欄位名稱與 §4 相同（snake_case）。
// 只存正規化資料：不得加入衍生欄位（going_count、connection_status、match…），那些在 serializer 即時計算。
import type {
  BadgeType,
  CalendarEntryKind,
  CollabMode,
  CommunityCategory,
  DateStr,
  DateTimeStr,
  EventStatus,
  EventType,
  Grade,
  InvitationPurpose,
  InvitationStatus,
  JoinDirection,
  JoinStatus,
  MemberRole,
  PostCategory,
  PostMode,
  RecruitStatus,
  ReportReason,
  ReportStatus,
  RsvpStatus,
  TagCategory,
  TagKind,
  TimeSlot,
  Visibility,
} from '@/api/types'

export interface UserRow {
  id: number
  username: string
  email: string
  password: string // mock 專用：明碼，只存在 mock（spec §12.9.3）
  nickname: string
  avatar_url: string | null
  school: string
  department: string
  grade: Grade | ''
  bio: string
  collab_modes: CollabMode[]
  time_slots: TimeSlot[]
  is_active: boolean
  created_at: DateTimeStr
  updated_at: DateTimeStr
}

export interface TagRow {
  id: number
  name: string
  name_key: string
  category: TagCategory
  is_preset: boolean
  created_by: number | null
  created_at: DateTimeStr
}

export interface UserTagRow {
  id: number
  user_id: number
  tag_id: number
  kind: TagKind
  note: string
  created_at: DateTimeStr
}

export interface InvitationRow {
  id: number
  sender_id: number
  receiver_id: number
  purpose: InvitationPurpose
  message: string
  status: InvitationStatus
  post_id: number | null
  created_at: DateTimeStr
  responded_at: DateTimeStr | null
}

export interface ConnectionRow {
  id: number
  user_a_id: number // 較小的 user id
  user_b_id: number // 較大的 user id
  purpose: InvitationPurpose
  invitation_id: number | null
  created_at: DateTimeStr
}

export interface MessageRow {
  id: number
  sender_id: number
  receiver_id: number
  body: string
  created_at: DateTimeStr
  read_at: DateTimeStr | null
}

export interface BlockRow {
  id: number
  blocker_id: number
  blocked_id: number
  created_at: DateTimeStr
}

export interface ReportRow {
  id: number
  reporter_id: number
  target_user_id: number
  reason: ReportReason
  detail: string
  status: ReportStatus
  created_at: DateTimeStr
  resolved_at: DateTimeStr | null
  resolved_by: number | null
  resolution_note: string
}

export interface SavedUserRow {
  user_id: number
  target_id: number
  created_at: DateTimeStr
}

export interface BadgeRow {
  id: number
  receiver_id: number
  giver_id: number
  badge_type: BadgeType
  hidden: boolean
  created_at: DateTimeStr
}

export interface PostRow {
  id: number
  author_id: number
  category: PostCategory
  subcategory: string
  title: string
  body: string
  need_type: string | null
  mode: PostMode
  time_slots: TimeSlot[]
  headcount: number | null
  image_url: string | null
  recruit_status: RecruitStatus | null
  created_at: DateTimeStr
  updated_at: DateTimeStr
}

export interface PostTagRow {
  post_id: number
  tag_id: number
}

export interface PostLikeRow {
  post_id: number
  user_id: number
  created_at: DateTimeStr
}

export interface PostCommentRow {
  id: number
  post_id: number
  author_id: number
  parent_id: number | null
  body: string
  created_at: DateTimeStr
}

export interface SavedPostRow {
  user_id: number
  post_id: number
  created_at: DateTimeStr
}

export interface CommunityRow {
  id: number
  name: string
  avatar_url: string | null
  category: CommunityCategory
  description: string
  goal_text: string
  max_members: number
  visibility: Visibility
  invite_code: string
  creator_id: number
  created_at: DateTimeStr
  updated_at: DateTimeStr
}

export interface CommunityTagRow {
  community_id: number
  tag_id: number
}

export interface CommunityMemberRow {
  id: number
  community_id: number
  user_id: number
  role: MemberRole
  joined_at: DateTimeStr
}

export interface CommunityJoinRequestRow {
  id: number
  community_id: number
  user_id: number
  direction: JoinDirection
  invited_by: number | null
  message: string
  status: JoinStatus
  created_at: DateTimeStr
  resolved_at: DateTimeStr | null
  resolved_by: number | null
}

export interface CommunityAnnouncementRow {
  id: number
  community_id: number
  author_id: number
  title: string
  body: string
  is_pinned: boolean
  created_at: DateTimeStr
  updated_at: DateTimeStr
}

export interface CommunityMessageRow {
  id: number
  community_id: number
  sender_id: number
  body: string
  created_at: DateTimeStr
}

export interface CommunityGoalRow {
  id: number
  community_id: number
  title: string
  description: string
  due_date: DateStr | null
  created_by: number
  created_at: DateTimeStr
}

export interface GoalItemRow {
  id: number
  goal_id: number
  title: string
  position: number
}

export interface GoalItemCompletionRow {
  item_id: number
  user_id: number
  completed_at: DateTimeStr
}

export interface EventRow {
  id: number
  community_id: number | null
  host_id: number
  title: string
  description: string
  event_type: EventType
  start_at: DateTimeStr
  end_at: DateTimeStr
  location: string
  online_url: string
  cover_url: string | null
  capacity: number | null
  rsvp_deadline: DateTimeStr | null
  status: EventStatus
  created_at: DateTimeStr
  updated_at: DateTimeStr
}

export interface EventTagRow {
  event_id: number
  tag_id: number
}

export interface EventRsvpRow {
  event_id: number
  user_id: number
  status: RsvpStatus
  updated_at: DateTimeStr
}

export interface CalendarEntryRow {
  id: number
  user_id: number
  title: string
  kind: CalendarEntryKind
  start_at: DateTimeStr
  end_at: DateTimeStr
  location: string
  note: string
  partner_id: number | null
  created_at: DateTimeStr
}

export interface ExchangeRecordRow {
  id: number
  user_id: number
  partner_id: number | null
  event_id: number | null
  title: string
  happened_at: DateTimeStr
  note: string
  created_at: DateTimeStr
}

/** 29 張表的名稱（不含 version／seeded_on／seq）。 */
export type TableName = keyof Omit<MockDb, 'version' | 'seeded_on' | 'seq'>

export interface MockDb {
  version: number
  seeded_on: DateStr
  /** 每張表下一個可用的自增 id。 */
  seq: Record<TableName, number>
  users: UserRow[]
  tags: TagRow[]
  user_tags: UserTagRow[]
  invitations: InvitationRow[]
  connections: ConnectionRow[]
  messages: MessageRow[]
  blocks: BlockRow[]
  reports: ReportRow[]
  saved_users: SavedUserRow[]
  badges: BadgeRow[]
  posts: PostRow[]
  post_tags: PostTagRow[]
  post_likes: PostLikeRow[]
  post_comments: PostCommentRow[]
  saved_posts: SavedPostRow[]
  communities: CommunityRow[]
  community_tags: CommunityTagRow[]
  community_members: CommunityMemberRow[]
  community_join_requests: CommunityJoinRequestRow[]
  community_announcements: CommunityAnnouncementRow[]
  community_messages: CommunityMessageRow[]
  community_goals: CommunityGoalRow[]
  goal_items: GoalItemRow[]
  goal_item_completions: GoalItemCompletionRow[]
  events: EventRow[]
  event_tags: EventTagRow[]
  event_rsvps: EventRsvpRow[]
  calendar_entries: CalendarEntryRow[]
  exchange_records: ExchangeRecordRow[]
}
