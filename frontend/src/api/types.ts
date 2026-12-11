// ===== 基本型別 =====
export type DateTimeStr = string; // 'YYYY-MM-DDTHH:mm:ss'，台北時間、無時區（spec §3.1）
export type DateStr = string;     // 'YYYY-MM-DD'

// ===== 列舉（spec §5） =====
export type Grade = '大一' | '大二' | '大三' | '大四' | '大五以上' | '碩士' | '博士' | '其他';
export type TagCategory = 'course' | 'skill' | 'sport' | 'language' | 'interest' | 'trait' | 'need';
export type TagKind = 'have' | 'want';
export type CollabMode = 'one_on_one' | 'group' | 'online' | 'offline';
export type TimeSlot = 'weekday_day' | 'weekday_night' | 'weekend_day' | 'weekend_night' | 'flexible';
export type InvitationPurpose = 'course' | 'skill' | 'interest' | 'project' | 'event' | 'other';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export type ConnectionStatus = 'self' | 'none' | 'pending_sent' | 'pending_received' | 'connected';
export type BadgeType =
  | 'explainer' | 'reliable' | 'efficient' | 'communicator' | 'presenter'
  | 'humorous' | 'helpful' | 'meticulous' | 'leader' | 'creative';
export type ReportReason = 'spam' | 'harassment' | 'inappropriate' | 'fake' | 'other';
export type PostCategory = 'course' | 'interest' | 'language' | 'recruit';
export type PostMode = 'online' | 'offline' | 'any';
export type RecruitStatus = 'open' | 'full' | 'closed';
export type CommunityCategory = 'course' | 'skill' | 'interest' | 'project' | 'language' | 'sport';
export type Visibility = 'public' | 'private';
export type MemberRole = 'owner' | 'admin' | 'member';
export type JoinDirection = 'request' | 'invite';
export type JoinStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type EventType = 'study' | 'language' | 'sport' | 'interest' | 'project' | 'other';
export type EventStatus = 'active' | 'cancelled';
export type RsvpStatus = 'going' | 'maybe' | 'not_going';
export type CalendarEntryKind = 'study' | 'exchange' | 'other';
export type ExploreTopic = 'course' | 'language' | 'skill' | 'interest' | 'project';

// ===== 共用 =====
export interface ApiErrorBody { detail: string; code: string; errors?: unknown[] }
export interface Page<T> { items: T[]; total: number; page: number; page_size: number }
export interface CursorPage<T> { items: T[]; has_more: boolean }

export interface TagRef { id: number; name: string; category: TagCategory }
export interface TagInput { name: string; category: TagCategory }
export interface CommunityRef { id: number; name: string }
export interface EventRef { id: number; title: string }

export interface UserSummary {
  id: number;
  username: string;
  nickname: string;
  avatar_url: string | null;
  school: string;
  department: string;
  grade: Grade | '';
}

export interface UserTag { id: number; tag: TagRef; kind: TagKind; note: string }

export interface MatchInfo { score: number; two_way: boolean; reasons: string[] }

export interface UserCard extends UserSummary {
  have_tags: TagRef[];   // kind=have 且 category≠trait
  want_tags: TagRef[];   // kind=want 且 category≠need
  trait_tags: TagRef[];
  need_tags: TagRef[];
  collab_modes: CollabMode[];
  time_slots: TimeSlot[];
  match: MatchInfo | null;
  is_saved: boolean;
  connection_status: ConnectionStatus;
}

// ===== 認證 §7.1 =====
export interface Me extends UserSummary {
  email: string;
  bio: string;
  collab_modes: CollabMode[];
  time_slots: TimeSlot[];
  created_at: DateTimeStr;
  profile_completed: boolean;
  /** 是否為管理員（app.admins）；只影響是否顯示「檢舉管理」入口，權限仍由後端判斷。 */
  is_admin: boolean;
}
export interface RegisterIn { username: string; email: string; password: string; nickname: string }
export interface LoginIn { login: string; password: string }
export interface TokenOut { access_token: string; token_type: 'bearer'; user: Me }
export interface ChangePasswordIn { current_password: string; new_password: string }

// ===== 我的 Profile 與標籤 §7.2 =====
export interface ProfileUpdateIn {
  nickname?: string;
  avatar_url?: string | null;
  school?: string;
  department?: string;
  grade?: Grade | '';
  bio?: string;
  collab_modes?: CollabMode[];
  time_slots?: TimeSlot[];
}
export interface UserTagCreateIn { name: string; category: TagCategory; kind: TagKind; note?: string }
export interface UserTagUpdateIn { name?: string; kind?: TagKind; note?: string }

// ===== 他人 Profile、Badge、封鎖、檢舉 §7.3 §7.4 =====
export interface BadgeSummary { badge_type: BadgeType; label: string; count: number; given_by_me: boolean }
export interface ProfileStats { connection_count: number; exchange_count: number; badge_count: number }
export interface ProfileConnection {
  status: ConnectionStatus;
  invitation_id: number | null;
  connection_id: number | null;
  purpose: InvitationPurpose | null;
}
export interface Profile extends UserCard {
  bio: string;
  tags: UserTag[];
  badges: BadgeSummary[];
  stats: ProfileStats;
  connection: ProfileConnection;
  is_blocked_by_me: boolean;
}
export interface MyBadge {
  id: number;
  badge_type: BadgeType;
  label: string;
  giver: UserSummary;
  created_at: DateTimeStr;
  hidden: boolean;
}
export interface BadgeGiveIn { badge_type: BadgeType }
export interface ReportIn { target_user_id: number; reason: ReportReason; detail?: string }

// ===== 檢舉管理（管理員）=====
export type ReportStatus = 'open' | 'dismissed' | 'actioned';
/** open＝待處理；resolved＝dismissed＋actioned（已處理）。 */
export type AdminReportFilter = ReportStatus | 'resolved';
export interface AdminReport {
  id: number;
  status: ReportStatus;
  reason: ReportReason;
  detail: string;
  created_at: DateTimeStr;
  reporter: UserSummary;
  target: UserSummary;
  /** 被檢舉者目前是否啟用（false＝已停用）。 */
  target_is_active: boolean;
  /** 同一被檢舉者累計被檢舉次數（含已處理）。 */
  target_report_count: number;
  resolved_at: DateTimeStr | null;
  resolution_note: string;
}
export interface AdminReportQuery { status?: AdminReportFilter; page?: number; page_size?: number }
export interface ResolveReportIn { action: 'dismiss' | 'suspend'; note?: string }
export interface IdOut { id: number }

// ===== 推播 =====
export interface PushSubscriptionIn { endpoint: string; p256dh: string; auth: string; user_agent?: string }
/** 本人目前的訂閱數（跨裝置）。 */
export interface PushStatus { count: number }

// ===== 探索、搜尋、媒合 §7.5 =====
export interface PeopleQuery {
  q?: string; course?: string; skill?: string; interest?: string; language?: string; need?: string;
  school?: string; department?: string; grade?: Grade;
  mode?: CollabMode; slot?: TimeSlot; topic?: ExploreTopic;
  sort?: 'match' | 'newest'; page?: number; page_size?: number;
}
export interface SearchResults {
  people: UserCard[]; people_total: number;
  posts: PostSummary[]; posts_total: number;
  communities: CommunitySummary[]; communities_total: number;
}
export interface TopicStat { topic: ExploreTopic; people_count: number; post_count: number }
export interface PublicPeer { id: number; nickname: string; avatar_url: string | null; headline_tag: string | null }
export interface PublicPeers { total_users: number; peers: PublicPeer[] }

// ===== 邀請與連結 §7.6 =====
export interface Invitation {
  id: number;
  sender: UserSummary;
  receiver: UserSummary;
  purpose: InvitationPurpose;
  message: string;
  status: InvitationStatus;
  post_id: number | null;
  created_at: DateTimeStr;
  responded_at: DateTimeStr | null;
}
export interface InvitationCreateIn { receiver_id: number; purpose: InvitationPurpose; message: string; post_id?: number | null }
export interface Connection { id: number; user: UserSummary; purpose: InvitationPurpose; created_at: DateTimeStr }
export interface AcceptOut { invitation: Invitation; connection: Connection }

// ===== 私訊 §7.7 =====
export interface Message {
  id: number;
  sender_id: number;
  receiver_id: number;
  body: string;
  created_at: DateTimeStr;
  read_at: DateTimeStr | null;
}
export interface Conversation { peer: UserSummary; last_message: Message; unread_count: number; can_send: boolean }
export interface MessageCreateIn { body: string }
export interface UnreadOut { total: number }

// ===== 論壇 §7.8 =====
export interface PostSummary {
  id: number;
  author: UserSummary;
  category: PostCategory;
  subcategory: string;
  title: string;
  excerpt: string;
  need_type: string | null;
  mode: PostMode;
  time_slots: TimeSlot[];
  headcount: number | null;
  recruit_status: RecruitStatus | null;
  image_url: string | null;
  tags: TagRef[];
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  saved_by_me: boolean;
  created_at: DateTimeStr;
}
export interface PostDetail extends PostSummary { body: string; updated_at: DateTimeStr }
export interface PostCreateIn {
  category: PostCategory;
  subcategory: string;
  title: string;
  body: string;
  tags: TagInput[];
  need_type?: string | null;
  mode: PostMode;
  time_slots: TimeSlot[];
  headcount?: number | null;
  image_url?: string | null;
}
export type PostUpdateIn = Partial<PostCreateIn>;
export interface PostStatusIn { recruit_status: RecruitStatus }
export interface LikeOut { like_count: number; liked_by_me: boolean }
export interface SaveOut { saved: boolean }
export interface Comment {
  id: number;
  post_id: number;
  author: UserSummary;
  parent_id: number | null;
  body: string;
  created_at: DateTimeStr;
  replies: Comment[];
}
export interface CommentCreateIn { body: string; parent_id?: number | null }
export interface PostQuery {
  q?: string; category?: PostCategory; subcategory?: string; tag?: string; tag_category?: TagCategory;
  need_type?: string; mode?: PostMode; recruit_status?: RecruitStatus; author_id?: number;
  sort?: 'newest' | 'popular'; page?: number; page_size?: number;
}

// ===== 社群 §7.9 =====
export interface CommunitySummary {
  id: number;
  name: string;
  avatar_url: string | null;
  category: CommunityCategory;
  excerpt: string;            // description 前 80 字
  visibility: Visibility;
  member_count: number;
  max_members: number;
  tags: TagRef[];
  member_preview: UserSummary[]; // 最多 5 位（owner 優先，再依加入時間），給 AvatarStack
  my_role: MemberRole | null;
  my_request_status: 'pending' | null;
  created_at: DateTimeStr;
}
export interface CommunityDetail extends CommunitySummary {
  description: string;
  goal_text: string;
  creator: UserSummary;
  invite_code: string | null;
  has_pending_invite: boolean;
}
export interface CommunityCreateIn {
  name: string;
  avatar_url?: string | null;
  category: CommunityCategory;
  tags: TagInput[];
  description: string;
  goal_text?: string;
  max_members: number;
  visibility: Visibility;
}
export type CommunityUpdateIn = Partial<CommunityCreateIn>;
export interface JoinIn { message?: string; invite_code?: string }
export interface JoinOut { status: 'joined' | 'pending'; community: CommunityDetail }
export interface Member { user: UserSummary; role: MemberRole; joined_at: DateTimeStr }
export interface RoleUpdateIn { role: 'admin' | 'member' }
export interface JoinRequest {
  id: number;
  community: CommunityRef;
  user: UserSummary;
  direction: JoinDirection;
  message: string;
  status: JoinStatus;
  created_at: DateTimeStr;
}
export interface InviteMemberIn { user_id: number }
export interface InviteCodeOut { invite_code: string }
export interface CommunityQuery {
  q?: string; category?: CommunityCategory; tag?: string; mine?: boolean; member_id?: number;
  visibility?: Visibility; sort?: 'popular' | 'newest'; page?: number; page_size?: number;
}

// ===== 社群內容 §7.10 =====
export interface Announcement {
  id: number;
  community_id: number;
  author: UserSummary;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: DateTimeStr;
  updated_at: DateTimeStr;
}
export interface AnnouncementIn { title: string; body: string; is_pinned?: boolean }
export type AnnouncementUpdateIn = Partial<AnnouncementIn>;
export interface CommunityMessage { id: number; community_id: number; sender: UserSummary; body: string; created_at: DateTimeStr }
export interface GoalItem { id: number; title: string; position: number; completed_count: number; completed_by_me: boolean }
export interface Goal {
  id: number;
  community_id: number;
  title: string;
  description: string;
  due_date: DateStr | null;
  created_by: UserSummary;
  created_at: DateTimeStr;
  items: GoalItem[];
  member_count: number;
  progress: number;     // 0–1
  my_progress: number;  // 0–1
}
export interface GoalCreateIn { title: string; description?: string; due_date?: DateStr | null; items: string[] }
export interface GoalUpdateIn { title?: string; description?: string; due_date?: DateStr | null }
export interface GoalItemCreateIn { title: string }

// ===== 活動 §7.11 =====
export interface EventSummary {
  id: number;
  title: string;
  event_type: EventType;
  start_at: DateTimeStr;
  end_at: DateTimeStr;
  location: string;
  online_url: string;
  cover_url: string | null;
  capacity: number | null;
  going_count: number;
  remaining: number | null;
  is_full: boolean;
  rsvp_deadline: DateTimeStr | null;
  rsvp_open: boolean;
  status: EventStatus;
  host: UserSummary;
  community: CommunityRef | null;
  tags: TagRef[];
  going_preview: UserSummary[]; // 最多 5 位 going（主辦人優先），給 AvatarStack
  my_rsvp: RsvpStatus | null;
}
export interface EventDetail extends EventSummary {
  description: string;
  attendees_going: UserSummary[];
  attendees_maybe: UserSummary[];
  can_edit: boolean;
}
export interface EventCreateIn {
  community_id?: number | null;
  title: string;
  description: string;
  event_type: EventType;
  start_at: DateTimeStr;
  end_at: DateTimeStr;
  location?: string;
  online_url?: string;
  cover_url?: string | null;
  capacity?: number | null;
  rsvp_deadline?: DateTimeStr | null;
  tags: TagInput[];
}
export type EventUpdateIn = Partial<Omit<EventCreateIn, 'community_id'>>;
export interface RsvpIn { status: RsvpStatus }
export interface RsvpOut { event: EventDetail; conflicts: CalendarItem[] }
export interface EventQuery {
  community_id?: number; scope?: 'upcoming' | 'past' | 'all'; event_type?: EventType; q?: string;
  mine?: 'hosting' | 'attending'; include_cancelled?: boolean; page?: number; page_size?: number;
}

// ===== 行事曆、交流紀錄、計數 §7.12 =====
export interface CalendarItem {
  source: 'event' | 'entry';
  id: number;                 // source=event → event id；entry → calendar_entries.id
  title: string;
  start_at: DateTimeStr;
  end_at: DateTimeStr;
  location: string;
  online_url: string;         // entry 為 ''
  community: CommunityRef | null;
  event_type: EventType | null;
  kind: CalendarEntryKind | null;
  rsvp_status: RsvpStatus | null;
  is_host: boolean;
  tags: TagRef[];
  partner: UserSummary | null;
  note: string;
}
export interface CalendarEntryIn {
  title: string;
  kind: CalendarEntryKind;
  start_at: DateTimeStr;
  end_at: DateTimeStr;
  location?: string;
  note?: string;
  partner_id?: number | null;
}
export interface CalendarEntryOut { entry: CalendarItem; conflicts: CalendarItem[] }
export interface ExchangeRecord {
  id: number;
  title: string;
  happened_at: DateTimeStr;
  note: string;
  partner: UserSummary | null;  // 從「我」的角度看的對方（我記錄的→partner；別人記錄我→記錄者）
  event: EventRef | null;
  recorded_by_me: boolean;
}
export interface ExchangeCreateIn { title: string; happened_at: DateTimeStr; note?: string; partner_id?: number | null; event_id?: number | null }
export interface Counters {
  unread_messages: number;
  pending_invitations: number;
  pending_community_invites: number;
  pending_join_requests: number;
}

// ===== 上傳 §7.13 =====
export interface UploadOut { url: string }

// ===== WebSocket §8 =====
export type WsServerEvent =
  | { type: 'hello'; data: { user_id: number } }
  | { type: 'pong'; data: Record<string, never> }
  | { type: 'dm.new'; data: { message: Message } }
  | { type: 'unread.update'; data: { total: number } }
  | { type: 'community.message'; data: { message: CommunityMessage } }
  | { type: 'error'; data: { code: string; detail: string } };
export type WsClientEvent = { type: 'ping'; data: Record<string, never> };
