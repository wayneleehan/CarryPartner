// 前端鏡像的列舉與中文標籤（spec §5）。代碼必須與後端 app/constants.py 完全一致。
import type {
  BadgeType,
  Grade,
  CollabMode,
  CommunityCategory,
  EventType,
  ExploreTopic,
  InvitationPurpose,
  MemberRole,
  PostCategory,
  PostMode,
  RecruitStatus,
  ReportReason,
  RsvpStatus,
  CalendarEntryKind,
  TagCategory,
  TimeSlot,
} from '@/api/types'

// §5.1 年級（存中文字串）
export const GRADES: Grade[] = [
  '大一',
  '大二',
  '大三',
  '大四',
  '大五以上',
  '碩士',
  '博士',
  '其他',
]

// §5.2 標籤類別
export const TAG_CATEGORY_LABELS: Record<TagCategory, string> = {
  course: '已修課程／課程',
  skill: '專業技能',
  sport: '運動',
  language: '外語',
  interest: '興趣',
  trait: '個人特質',
  need: '需求標籤',
}

// Profile 上 have 標籤的分組順序（§5.2）；need 在另一區，不在此列
export const TAG_CATEGORY_ORDER: TagCategory[] = [
  'course',
  'skill',
  'language',
  'sport',
  'interest',
  'trait',
]

// §5.3 預設標籤（seed 與 init 時寫入，is_preset=True）
export const PRESET_TAGS: Record<TagCategory, string[]> = {
  course: [
    '初級會計',
    '中級會計',
    '經濟學原理',
    '個體經濟學',
    '總體經濟學',
    '財務管理',
    '統計學',
    '微積分',
    '管理學',
    '行銷管理',
    '資料結構',
    '程式設計',
    '資料庫管理',
    '資訊管理導論',
    '系統分析與設計',
    '民法概要',
  ],
  skill: [
    'Python',
    'Java',
    'C++',
    'JavaScript',
    'SQL',
    'R',
    'Excel',
    'Photoshop',
    'Illustrator',
    'Figma',
    '影片剪輯',
    '簡報設計',
    'UI/UX 設計',
    '資料分析',
    '機器學習',
    '網頁開發',
    '企劃撰寫',
    '攝影後製',
  ],
  sport: ['羽球', '籃球', '排球', '網球', '桌球', '游泳', '慢跑', '健身', '瑜珈', '登山'],
  language: ['英文', '日文', '韓文', '法文', '德文', '西班牙文', '台語', '手語'],
  interest: [
    '攝影',
    '音樂',
    '吉他',
    '鋼琴',
    '旅行',
    '電影',
    '閱讀',
    '桌遊',
    '烹飪',
    '咖啡',
    '繪畫',
    '動漫',
    '寫作',
    'Podcast',
  ],
  trait: [
    '擅長報告',
    '很會講笑話',
    '效率高',
    '高敏感細膩',
    '低敏感抗壓',
    '細心',
    '有耐心',
    '善於傾聽',
    '點子很多',
    '領導力',
    '準時守信',
    '很會統整筆記',
    '樂於分享',
    '溝通協調',
    '執行力強',
  ],
  need: [
    '觀念解說',
    '考試準備',
    '筆記交流',
    '找讀書夥伴',
    '找分組組員',
    '技能學習',
    '興趣交流',
    '語言交換',
    '活動夥伴',
    '專案合作',
  ],
}

export const NEED_PRESETS: string[] = PRESET_TAGS.need
export const TRAIT_PRESETS: string[] = PRESET_TAGS.trait

// §5.4 合作偏好
export const COLLAB_MODE_LABELS: Record<CollabMode, string> = {
  one_on_one: '一對一討論',
  group: '小組交流',
  online: '線上交流',
  offline: '實體交流',
}

export const TIME_SLOT_LABELS: Record<TimeSlot, string> = {
  weekday_day: '平日白天',
  weekday_night: '平日晚上',
  weekend_day: '週末白天',
  weekend_night: '週末晚上',
  flexible: '時間彈性',
}

// §5.5 交流邀請目的
export const PURPOSE_LABELS: Record<InvitationPurpose, string> = {
  course: '課程學習',
  skill: '技能交流',
  interest: '興趣交流',
  project: '專案合作',
  event: '活動邀約',
  other: '其他',
}

// §5.6 Badge（全正向）
export const BADGE_META: Record<BadgeType, { label: string; icon: string }> = {
  explainer: { label: '超會解說', icon: 'lightbulb' },
  reliable: { label: '準時可靠', icon: 'clock' },
  efficient: { label: '效率超高', icon: 'zap' },
  communicator: { label: '溝通順暢', icon: 'message-circle' },
  presenter: { label: '報告高手', icon: 'presentation' },
  humorous: { label: '幽默風趣', icon: 'smile' },
  helpful: { label: '熱心助人', icon: 'hand-heart' },
  meticulous: { label: '細心周到', icon: 'search-check' },
  leader: { label: '帶隊能力', icon: 'flag' },
  creative: { label: '點子王', icon: 'sparkles' },
}

// §5.7 檢舉原因
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: '廣告或垃圾訊息',
  harassment: '騷擾',
  inappropriate: '不當內容',
  fake: '假帳號',
  other: '其他',
}

// §5.8 論壇分類與子分類（subcategory 存中文）
export const POST_CATEGORY_LABELS: Record<PostCategory, string> = {
  course: '課程交流',
  interest: '興趣交流',
  language: '語言交流',
  recruit: '專案與活動招募',
}

export const POST_SUBCATEGORIES: Record<PostCategory, string[]> = {
  course: ['課程問題', '觀念討論', '筆記分享', '資源交流', '考試準備'],
  interest: ['攝影交流', '運動交流', '音樂交流', '旅行交流', '其他興趣'],
  language: ['日文口說', '英文練習', '韓文交流', '其他語言'],
  recruit: ['尋找專案組員', '尋找設計或剪輯夥伴', '找活動夥伴', '找讀書夥伴'],
}

export const POST_MODE_LABELS: Record<PostMode, string> = {
  online: '線上',
  offline: '實體',
  any: '皆可',
}

export const RECRUIT_STATUS_LABELS: Record<RecruitStatus, string> = {
  open: '徵求中',
  full: '已額滿',
  closed: '已結束',
}

// §5.9 社群分類與角色
export const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
  course: '課程學習',
  skill: '技能交流',
  interest: '興趣交流',
  project: '專案合作',
  language: '語言交換',
  sport: '運動活動',
}

export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: '建立者',
  admin: '管理員',
  member: '一般成員',
}

// §5.10 活動類型、RSVP、行事曆項目
export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  study: '讀書會',
  language: '語言交換',
  sport: '運動活動',
  interest: '興趣交流',
  project: '專案討論',
  other: '其他聚會',
}

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  going: '參加',
  maybe: '不確定',
  not_going: '不參加',
}

export const ENTRY_KIND_LABELS: Record<CalendarEntryKind, string> = {
  study: '個人讀書',
  exchange: '已安排的交流',
  other: '其他',
}

// §5.11 探索主題（1.1-C 熱門主題入口）
export const EXPLORE_TOPICS: { key: ExploreTopic; title: string; subtitle: string; icon: string }[] = [
  { key: 'course', title: '課程學習', subtitle: '初級會計、經濟學、財務管理', icon: 'book-open' },
  { key: 'language', title: '語言交流', subtitle: '英文、日文、韓文', icon: 'languages' },
  { key: 'skill', title: '技能交流', subtitle: 'Python、Java、剪輯、設計', icon: 'code' },
  { key: 'interest', title: '興趣交流', subtitle: '攝影、運動、音樂、旅行', icon: 'camera' },
  { key: 'project', title: '專案合作', subtitle: '程式開發、企劃、設計、影片製作', icon: 'lightbulb' },
]
