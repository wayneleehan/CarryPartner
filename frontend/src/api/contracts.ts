// 前端 API 契約（spec §12.7、§12.9.2；plan F02）。建立後凍結：方法名稱與簽名不得改變。
// 所有 http 實作與 mock handler 都必須實作這裡的介面；頁面只透過切換檔（@/api/<domain>）呼叫。
import type {
  AcceptOut,
  AdminReport,
  AdminReportQuery,
  PushStatus,
  PushSubscriptionIn,
  Announcement,
  AnnouncementIn,
  AnnouncementUpdateIn,
  BadgeGiveIn,
  BadgeSummary,
  BadgeType,
  CalendarEntryIn,
  CalendarEntryOut,
  CalendarItem,
  ChangePasswordIn,
  Comment,
  CommentCreateIn,
  CommunityCreateIn,
  CommunityDetail,
  CommunityMessage,
  CommunityQuery,
  CommunitySummary,
  CommunityUpdateIn,
  Connection,
  Conversation,
  Counters,
  CursorPage,
  DateStr,
  DateTimeStr,
  EventCreateIn,
  EventDetail,
  EventQuery,
  EventSummary,
  EventUpdateIn,
  ExchangeCreateIn,
  ExchangeRecord,
  Goal,
  GoalCreateIn,
  GoalItemCreateIn,
  GoalUpdateIn,
  IdOut,
  InviteCodeOut,
  InviteMemberIn,
  Invitation,
  InvitationCreateIn,
  JoinIn,
  JoinOut,
  JoinRequest,
  LikeOut,
  LoginIn,
  Me,
  Member,
  Message,
  MessageCreateIn,
  MyBadge,
  Page,
  PeopleQuery,
  PostCreateIn,
  PostDetail,
  PostQuery,
  PostStatusIn,
  PostSummary,
  PostUpdateIn,
  Profile,
  ProfileUpdateIn,
  PublicPeers,
  RegisterIn,
  ReportIn,
  ResolveReportIn,
  RoleUpdateIn,
  RsvpIn,
  RsvpOut,
  SaveOut,
  SearchResults,
  TagCategory,
  TagRef,
  TokenOut,
  TopicStat,
  UnreadOut,
  UploadOut,
  UserCard,
  UserSummary,
  UserTag,
  UserTagCreateIn,
  UserTagUpdateIn,
} from './types'

// ===== auth（§7.1）=====
export interface AuthApi {
  register(b: RegisterIn): Promise<TokenOut>
  login(b: LoginIn): Promise<TokenOut>
  logout(): Promise<void>
  fetchMe(): Promise<Me>
  changePassword(b: ChangePasswordIn): Promise<void>
  /** 永久刪除自己的帳號與所有資料；confirm 必須等於本人 username。 */
  deleteAccount(confirm: string): Promise<void>
}

// ===== profile（§7.2）=====
export interface ProfileApi {
  updateProfile(b: ProfileUpdateIn): Promise<Me>
  listMyTags(): Promise<UserTag[]>
  addMyTag(b: UserTagCreateIn): Promise<UserTag>
  updateMyTag(id: number, b: UserTagUpdateIn): Promise<UserTag>
  deleteMyTag(id: number): Promise<void>
  searchTags(p: { category?: TagCategory; q?: string; limit?: number }): Promise<TagRef[]>
}

// ===== users（§7.3、§7.4）=====
export interface UsersApi {
  getProfile(id: number): Promise<Profile>
  saveUser(id: number): Promise<void>
  unsaveUser(id: number): Promise<void>
  listSavedUsers(): Promise<UserCard[]>
  blockUser(id: number): Promise<void>
  unblockUser(id: number): Promise<void>
  listBlocks(): Promise<UserSummary[]>
  reportUser(b: ReportIn): Promise<IdOut>
  giveBadge(userId: number, b: BadgeGiveIn): Promise<BadgeSummary[]>
  withdrawBadge(userId: number, t: BadgeType): Promise<void>
  listMyBadges(): Promise<MyBadge[]>
  hideMyBadge(id: number): Promise<void>
  restoreMyBadge(id: number): Promise<void>
}

// ===== discover（§7.5）=====
export interface DiscoverApi {
  getRecommendations(limit?: number): Promise<UserCard[]>
  searchPeople(q: PeopleQuery): Promise<Page<UserCard>>
  searchAll(p: { q: string; type?: 'all' | 'people' | 'posts' | 'communities'; limit?: number }): Promise<SearchResults>
  getTopicStats(): Promise<TopicStat[]>
  getPublicPeers(limit?: number): Promise<PublicPeers>
}

// ===== invitations（§7.6）=====
export interface InvitationsApi {
  sendInvitation(b: InvitationCreateIn): Promise<Invitation>
  listInvitations(p?: { box?: 'received' | 'sent'; status?: 'pending' | 'all' }): Promise<Invitation[]>
  acceptInvitation(id: number): Promise<AcceptOut>
  declineInvitation(id: number): Promise<Invitation>
  cancelInvitation(id: number): Promise<Invitation>
  listConnections(q?: string): Promise<Connection[]>
  removeConnection(id: number): Promise<void>
}

// ===== messages（§7.7）=====
export interface MessagesApi {
  listConversations(): Promise<Conversation[]>
  listMessages(peerId: number, p?: { before_id?: number; limit?: number }): Promise<CursorPage<Message>>
  sendMessage(peerId: number, b: MessageCreateIn): Promise<Message>
  markRead(peerId: number): Promise<UnreadOut>
  getUnreadCount(): Promise<UnreadOut>
}

// ===== posts（§7.8）=====
export interface PostsApi {
  listPosts(q: PostQuery): Promise<Page<PostSummary>>
  getPost(id: number): Promise<PostDetail>
  createPost(b: PostCreateIn): Promise<PostDetail>
  updatePost(id: number, b: PostUpdateIn): Promise<PostDetail>
  updatePostStatus(id: number, b: PostStatusIn): Promise<PostDetail>
  deletePost(id: number): Promise<void>
  likePost(id: number): Promise<LikeOut>
  unlikePost(id: number): Promise<LikeOut>
  savePost(id: number): Promise<SaveOut>
  unsavePost(id: number): Promise<SaveOut>
  listComments(postId: number): Promise<Comment[]>
  addComment(postId: number, b: CommentCreateIn): Promise<Comment>
  deleteComment(id: number): Promise<void>
  listSavedPosts(): Promise<PostSummary[]>
}

// ===== communities（§7.9）=====
export interface CommunitiesApi {
  listCommunities(q: CommunityQuery): Promise<Page<CommunitySummary>>
  getRecommendedCommunities(limit?: number): Promise<CommunitySummary[]>
  createCommunity(b: CommunityCreateIn): Promise<CommunityDetail>
  getCommunity(id: number): Promise<CommunityDetail>
  updateCommunity(id: number, b: CommunityUpdateIn): Promise<CommunityDetail>
  deleteCommunity(id: number): Promise<void>
  joinCommunity(id: number, b: JoinIn): Promise<JoinOut>
  leaveCommunity(id: number): Promise<void>
  listMembers(id: number): Promise<Member[]>
  updateMemberRole(id: number, userId: number, b: RoleUpdateIn): Promise<Member>
  removeMember(id: number, userId: number): Promise<void>
  listJoinRequests(id: number): Promise<JoinRequest[]>
  approveJoinRequest(id: number, requestId: number): Promise<JoinRequest>
  rejectJoinRequest(id: number, requestId: number): Promise<JoinRequest>
  inviteMember(id: number, b: InviteMemberIn): Promise<JoinRequest>
  regenerateInviteCode(id: number): Promise<InviteCodeOut>
  listMyCommunityInvites(): Promise<JoinRequest[]>
  acceptCommunityInvite(requestId: number): Promise<JoinRequest>
  declineCommunityInvite(requestId: number): Promise<JoinRequest>
}

// ===== communityContent（§7.10）=====
export interface CommunityContentApi {
  listAnnouncements(cid: number): Promise<Announcement[]>
  createAnnouncement(cid: number, b: AnnouncementIn): Promise<Announcement>
  updateAnnouncement(cid: number, aid: number, b: AnnouncementUpdateIn): Promise<Announcement>
  deleteAnnouncement(cid: number, aid: number): Promise<void>
  listCommunityMessages(cid: number, p?: { before_id?: number; limit?: number }): Promise<CursorPage<CommunityMessage>>
  sendCommunityMessage(cid: number, b: MessageCreateIn): Promise<CommunityMessage>
  listGoals(cid: number): Promise<Goal[]>
  createGoal(cid: number, b: GoalCreateIn): Promise<Goal>
  updateGoal(cid: number, gid: number, b: GoalUpdateIn): Promise<Goal>
  deleteGoal(cid: number, gid: number): Promise<void>
  addGoalItem(cid: number, gid: number, b: GoalItemCreateIn): Promise<Goal>
  deleteGoalItem(cid: number, itemId: number): Promise<Goal>
  completeGoalItem(cid: number, itemId: number): Promise<Goal>
  uncompleteGoalItem(cid: number, itemId: number): Promise<Goal>
}

// ===== events（§7.11）=====
export interface EventsApi {
  listEvents(q: EventQuery): Promise<Page<EventSummary>>
  getEvent(id: number): Promise<EventDetail>
  createEvent(b: EventCreateIn): Promise<EventDetail>
  updateEvent(id: number, b: EventUpdateIn): Promise<EventDetail>
  cancelEvent(id: number): Promise<EventDetail>
  rsvpEvent(id: number, b: RsvpIn): Promise<RsvpOut>
  cancelRsvp(id: number): Promise<void>
}

// ===== calendar（§7.12）=====
export interface CalendarApi {
  getCalendar(p: { start: DateStr; end: DateStr }): Promise<CalendarItem[]>
  checkConflicts(p: { start_at: DateTimeStr; end_at: DateTimeStr; exclude_event_id?: number; exclude_entry_id?: number }): Promise<CalendarItem[]>
  createCalendarEntry(b: CalendarEntryIn): Promise<CalendarEntryOut>
  updateCalendarEntry(id: number, b: Partial<CalendarEntryIn>): Promise<CalendarEntryOut>
  deleteCalendarEntry(id: number): Promise<void>
  listExchanges(): Promise<ExchangeRecord[]>
  createExchange(b: ExchangeCreateIn): Promise<ExchangeRecord>
  deleteExchange(id: number): Promise<void>
  getCounters(): Promise<Counters>
}

// ===== admin（檢舉管理；僅管理員，其餘 403 `forbidden`）=====
export interface AdminApi {
  listReports(q?: AdminReportQuery): Promise<Page<AdminReport>>
  /** dismiss＝略過；suspend＝停用被檢舉者並標為已處理。回傳更新後的檢舉。 */
  resolveReport(id: number, b: ResolveReportIn): Promise<AdminReport>
  /** 停用／恢復帳號；不可停用自己。 */
  setUserActive(userId: number, active: boolean): Promise<void>
}

// ===== push（Web Push 訂閱；實際發送由後端 Edge Function 負責）=====
export interface PushApi {
  /** 新增或更新訂閱（endpoint 必須 https）；每人最多 10 筆，超過刪最舊。 */
  savePushSubscription(b: PushSubscriptionIn): Promise<PushStatus>
  deletePushSubscription(endpoint: string): Promise<PushStatus>
  getPushStatus(): Promise<PushStatus>
}

// ===== uploads（§7.13）=====
export interface UploadsApi {
  uploadImage(file: File): Promise<UploadOut>
}
