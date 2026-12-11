// F16：社群 demo 資料（spec §4.6、§13.2、§13.4）。正本；後端 seed 照抄。
// 直接寫入傳入的 db（不呼叫 getDb()）。社群 ID 固定照 §13.4（C），其他表的 ID 由 nextId 連號。
import type { MockDb } from '@/api/mock/schema'
import type { CommunityCategory, MemberRole, TagCategory, Visibility } from '@/api/types'
import { at } from '../clock'
import { ensureTag, nextId } from '../db'
import { C, U } from '../ids'

// [天數偏移（負數＝過去）, 'HH:mm']
type When = [number, string]
type Tag = [TagCategory, string]
type MemberEntry = [user: number, role: MemberRole, joined: When]

interface CommunitySeed {
  id: number
  name: string
  category: CommunityCategory
  visibility: Visibility
  max_members: number
  invite_code: string
  owner: number
  created: When
  description: string
  goal_text: string
  tags: Tag[]
  members: MemberEntry[]
}

const COMMUNITIES: CommunitySeed[] = [
  {
    id: C.python,
    name: 'Python 初學者交流',
    category: 'skill',
    visibility: 'public',
    max_members: 50,
    invite_code: 'py-friends',
    owner: U.jiahao,
    created: [-75, '19:30'],
    description:
      '給剛開始接觸 Python 的同學一個穩定的交流空間。每週會有小型讀書會、爬蟲與資料處理的工作坊，練習時遇到的問題也歡迎丟上來一起討論。不需要任何程式基礎，願意動手就好。',
    goal_text: '八週內從零完成 Python 入門，能獨立寫出簡單的資料處理程式。',
    tags: [
      ['skill', 'Python'],
      ['course', '程式設計'],
      ['skill', '資料分析'],
    ],
    members: [
      [U.jiahao, 'owner', [-75, '19:30']],
      [U.demo, 'member', [-40, '20:00']],
      [U.boyu, 'member', [-50, '20:00']],
      [U.mia, 'member', [-30, '20:00']],
      [U.guanting, 'member', [-25, '20:00']],
      [U.youchen, 'member', [-22, '20:00']],
      [U.yating, 'member', [-20, '20:00']],
      [U.chengen, 'member', [-19, '09:30']],
      [U.yongqing, 'member', [-15, '20:00']],
      [U.junjie, 'member', [-12, '20:00']],
      [U.xinyu, 'member', [-10, '20:00']],
      [U.lisa, 'member', [-8, '20:00']],
      [U.xiaohan, 'member', [-5, '20:00']],
      [U.kevin, 'member', [-28, '20:00']],
    ],
  },
  {
    id: C.photo,
    name: '校園攝影同好會',
    category: 'interest',
    visibility: 'public',
    max_members: 10,
    invite_code: 'photo-club',
    owner: U.zhihan,
    created: [-60, '18:00'],
    description:
      '以拍照為主的校園社團，每月安排一次外拍，平時在聊天室互相點評作品、交換後製技巧。手機也能拍，器材多寡不影響參與。',
    goal_text: '每月至少完成一次外拍，並把作品整理成同好會相簿。',
    tags: [
      ['interest', '攝影'],
      ['skill', '攝影後製'],
      ['interest', '旅行'],
    ],
    // 10 人，已達上限（展示 community_full）
    members: [
      [U.zhihan, 'owner', [-60, '18:00']],
      [U.ziqing, 'member', [-45, '20:00']],
      [U.xiaoyun, 'member', [-30, '20:00']],
      [U.yating, 'member', [-28, '20:00']],
      [U.chengen, 'member', [-26, '20:00']],
      [U.yongqing, 'member', [-22, '20:00']],
      [U.junjie, 'member', [-18, '20:00']],
      [U.xinyu, 'member', [-16, '20:00']],
      [U.lisa, 'member', [-14, '20:00']],
      [U.xiaohan, 'member', [-9, '20:00']],
    ],
  },
  {
    id: C.accounting,
    name: '初會期中衝刺讀書會',
    category: 'course',
    visibility: 'private',
    max_members: 20,
    invite_code: 'acct-sprint',
    owner: U.pinyu,
    created: [-40, '20:30'],
    description:
      '為了期中考而組的小型讀書會，目前以初級會計為主。每週三晚上線上共讀，互相講解分錄與報表的觀念，進度表放在共用文件。歡迎認真準備期中的同學加入。',
    goal_text: '期中考前完成初級會計 Ch1 至 Ch6。',
    tags: [
      ['course', '初級會計'],
      ['course', '財務管理'],
      ['skill', 'Excel'],
    ],
    members: [
      [U.pinyu, 'owner', [-40, '20:30']],
      [U.azhe, 'member', [-35, '20:00']],
      [U.youchen, 'member', [-30, '20:00']],
      [U.chengen, 'member', [-22, '20:00']],
      [U.yongqing, 'member', [-20, '20:00']],
      [U.junjie, 'member', [-18, '20:00']],
      [U.xinyu, 'member', [-12, '20:00']],
      [U.xiaohan, 'member', [-10, '20:00']],
    ],
  },
  {
    id: C.japanese,
    name: '日文口說練習社',
    category: 'language',
    visibility: 'public',
    max_members: 30,
    invite_code: 'jp-speak',
    owner: U.yuki,
    created: [-50, '20:00'],
    description:
      '每週固定的日文口說練習時段，從自我介紹到日常對話都可以練。程度從初學到 N2 都有人，大家習慣日文和英文混合交流，沒有壓力，說錯就重來。',
    goal_text: '一起練習日常會話，每週至少完成三次線上口說。',
    tags: [
      ['language', '日文'],
      ['language', '英文'],
      ['interest', '電影'],
    ],
    members: [
      [U.yuki, 'owner', [-50, '20:00']],
      [U.mia, 'member', [-40, '20:00']],
      [U.youchen, 'member', [-33, '20:00']],
      [U.yating, 'member', [-30, '20:00']],
      [U.yongqing, 'member', [-25, '20:00']],
      [U.junjie, 'member', [-20, '20:00']],
      [U.xinyu, 'member', [-15, '20:00']],
      [U.lisa, 'member', [-12, '20:00']],
      [U.xiaohan, 'member', [-6, '20:00']],
    ],
  },
  {
    id: C.badminton,
    name: '週末羽球團',
    category: 'sport',
    visibility: 'public',
    max_members: 16,
    invite_code: 'badminton',
    owner: U.yanting,
    created: [-35, '21:00'],
    description:
      '每週六早上在市立運動中心打羽球，程度不限，會先分組熱身再排雙打與單打。場地費採 AA 制，有興趣的同學直接來就好，也會幫新手找練習夥伴。',
    goal_text: '每週固定運動，秋季循環賽每人至少打滿六場。',
    tags: [
      ['sport', '羽球'],
      ['sport', '慢跑'],
      ['sport', '健身'],
    ],
    members: [
      [U.yanting, 'owner', [-35, '21:00']],
      [U.demo, 'member', [-30, '20:00']],
      [U.boyu, 'member', [-28, '20:00']],
      [U.xiaoyun, 'member', [-20, '20:00']],
      [U.kevin, 'member', [-18, '20:00']],
      [U.junjie, 'member', [-15, '20:00']],
      [U.lisa, 'member', [-13, '21:30']],
      [U.xiaohan, 'member', [-7, '20:00']],
    ],
  },
  {
    id: C.project,
    name: '專題開發夥伴',
    category: 'project',
    visibility: 'private',
    max_members: 12,
    invite_code: 'dev-buddies',
    owner: U.yuxiang,
    created: [-14, '19:00'],
    description:
      '一群想一起做專題 App 的同學，目前正在做校園社團活動排程工具。成員分工包含前端、後端、UI 與使用者訪談，每週固定開會並記錄進度。需要有實際開發或設計經驗的同學優先。',
    goal_text: '兩個月內完成專題 App 的第一版 MVP，並完成使用者測試。',
    tags: [
      ['skill', 'UI/UX 設計'],
      ['skill', 'Figma'],
      ['skill', '網頁開發'],
    ],
    members: [
      [U.yuxiang, 'owner', [-14, '19:00']],
      [U.demo, 'admin', [-12, '20:00']],
      [U.guanting, 'member', [-10, '20:00']],
      [U.boyu, 'member', [-9, '20:00']],
      [U.jiahao, 'member', [-8, '20:00']],
      [U.yongqing, 'member', [-6, '20:00']],
    ],
  },
]

// 入會申請／邀請：direction request＝使用者申請（管理員審核）；invite＝管理員邀請（使用者回覆）
interface JoinSeed {
  community: number
  user: number
  direction: 'request' | 'invite'
  invited_by: number | null
  message: string
  status: 'pending' | 'approved'
  created: When
  resolved?: { at: When; by: number }
}

const JOIN_REQUESTS: JoinSeed[] = [
  {
    community: C.project,
    user: U.siyu,
    direction: 'request',
    invited_by: null,
    message: '想找專題組員，後端跟 UI 都可以幫忙，前端也有基礎。',
    status: 'pending',
    created: [-2, '20:40'],
  },
  {
    community: C.accounting,
    user: U.xiaoyu,
    direction: 'request',
    invited_by: null,
    message: '會計基礎比較弱，想跟大家一起衝刺期中。',
    status: 'pending',
    created: [-1, '22:10'],
  },
  {
    community: C.accounting,
    user: U.demo,
    direction: 'invite',
    invited_by: U.pinyu,
    message: '一起準備期中吧，你之前整理的 Excel 範例很實用。',
    status: 'pending',
    created: [-3, '10:20'],
  },
  {
    community: C.python,
    user: U.chengen,
    direction: 'invite',
    invited_by: U.jiahao,
    message: '完全沒有基礎也沒關係，歡迎一起從頭學！',
    status: 'approved',
    created: [-20, '21:00'],
    resolved: { at: [-19, '09:30'], by: U.jiahao },
  },
  {
    community: C.badminton,
    user: U.lisa,
    direction: 'invite',
    invited_by: U.yanting,
    message: '週末想找地方運動，歡迎你加入！',
    status: 'approved',
    created: [-14, '18:00'],
    resolved: { at: [-13, '21:30'], by: U.lisa },
  },
]

interface AnnouncementSeed {
  community: number
  author: number
  title: string
  body: string
  pinned: boolean
  created: When
}

const ANNOUNCEMENTS: AnnouncementSeed[] = [
  {
    community: C.python,
    author: U.jiahao,
    title: '爬蟲工作坊報名開放',
    body: '近期的「Python 爬蟲實作工作坊」名額 20 人，請先確認電腦已安裝 Python 3.12。活動開始前有問題可以先在聊天室提問。',
    pinned: true,
    created: [-6, '19:50'],
  },
  {
    community: C.python,
    author: U.jiahao,
    title: '讀書會時間調整',
    body: '之後每週四晚上的小型讀書會改為 19:30 開始，地點仍在政大圖書館二樓討論區。',
    pinned: false,
    created: [-3, '18:00'],
  },
  {
    community: C.photo,
    author: U.zhihan,
    title: '外拍行程說明',
    body: '華山文創園區的外拍會分組進行，主題包含人像與街拍。請穿著舒適、帶足電量，現場會有人協助構圖。',
    pinned: true,
    created: [-4, '18:00'],
  },
  {
    community: C.photo,
    author: U.zhihan,
    title: '同好會人數已達上限',
    body: '目前社團已達 10 人上限，新成員請等待成員退出後再申請。平時也歡迎在聊天室分享作品與拍攝心得。',
    pinned: false,
    created: [-10, '19:00'],
  },
  {
    community: C.accounting,
    author: U.pinyu,
    title: '期中考前讀書進度表',
    body: '目標是期中考前完成初級會計 Ch1 至 Ch6。每週三晚上 20:30 線上共讀，進度請在共用文件勾選更新。',
    pinned: true,
    created: [-9, '20:00'],
  },
  {
    community: C.accounting,
    author: U.pinyu,
    title: '線上共讀連線說明',
    body: '線上會議連結固定放在聊天室，請提前十分鐘上線測試麥克風，有問題直接在社群提問。',
    pinned: false,
    created: [-7, '21:00'],
  },
  {
    community: C.japanese,
    author: U.yuki,
    title: '每週三晚上的練習時段',
    body: '固定每週三 19:30 開始線上口說練習，每次一小時。初學、中級、N2 以上程度都歡迎，不需要事先準備。',
    pinned: true,
    created: [-12, '20:00'],
  },
  {
    community: C.badminton,
    author: U.yanting,
    title: '週六晨練與場地規則',
    body: '每週六 09:00 在市立運動中心集合，場地費採 AA 制。請提前十分鐘到場，臨時無法出席請先在聊天室說明。',
    pinned: true,
    created: [-20, '21:00'],
  },
  {
    community: C.badminton,
    author: U.yanting,
    title: '友誼賽取消通知',
    body: '原定的羽球友誼賽因場地臨時被借用而取消，改為近期的週六早上加練一場雙打，時間不變，請大家留意。',
    pinned: false,
    created: [-4, '12:00'],
  },
  {
    community: C.project,
    author: U.yuxiang,
    title: '專題提案腦力激盪',
    body: '近期晚上 19:00 在圖書館討論室進行提案腦力激盪，請每位成員先準備一個想解決的校園問題，帶到會議上討論。',
    pinned: true,
    created: [-3, '21:00'],
  },
  {
    community: C.project,
    author: U.yuxiang,
    title: '使用者訪談進度',
    body: '目前已完成 2 位同學的訪談，還缺 3 位。題目與紀錄表已放在共用資料夾，請大家盡量在本週內完成。',
    pinned: false,
    created: [-2, '18:30'],
  },
]

// 聊天：[發送者, 天數偏移, 'HH:mm', 內文]，只由成員發送，皆為過去 1–6 天
const CHAT: Array<[number, Array<[number, number, string, string]>]> = [
  [
    C.python,
    [
      [U.jiahao, -6, '20:05', '大家好，歡迎來到 Python 初學者交流，不管是剛開始還是卡在某個地方都可以問。'],
      [U.chengen, -6, '20:12', '我是完全沒寫過程式的，第一週的變數跟型別可以先看哪一章？'],
      [U.jiahao, -6, '20:20', '建議先把 print、input 和字串操作跑一遍，每個範例都改一下數字看結果。'],
      [U.demo, -5, '21:02', '我上週把 for 迴圈搞懂了，但 while 還是會一直跑不停，有人遇過嗎？'],
      [U.kevin, -5, '21:10', '通常是迴圈裡忘了更新條件變數，印出來看一下值就知道了。'],
      [U.boyu, -4, '19:45', '我整理了一份 list 和 dict 的小抄，下次讀書會可以帶來分享。'],
      [U.junjie, -4, '22:30', '我也想要，會計系的報表資料常常要這樣處理。'],
      [U.lisa, -3, '18:40', '我之前用 requests 抓過資料，要注意網站的 robots.txt 和請求頻率。'],
      [U.xiaohan, -2, '21:15', '請問有人覺得 VS Code 和 Jupyter 哪個比較適合初學？'],
      [U.youchen, -2, '21:40', 'Jupyter 比較直覺，每一格跑完結果就在下面，新手比較好上手。'],
      [U.xinyu, -1, '20:50', '我用 VS Code 裝 Python 擴充套件，兩個都可以試試看。'],
      [U.mia, -1, '22:00', '有沒有人想找週末一起寫 LeetCode 簡單題？'],
      [U.yating, -1, '22:20', '我可以！我比較晚上有空。'],
    ],
  ],
  [
    C.photo,
    [
      [U.zhihan, -5, '18:00', '華山外拍的活動已經開放報名，名額有限，有興趣的同學可以先去看看。'],
      [U.xiaoyun, -5, '18:30', '請問外拍要帶什麼器材？我只有手機。'],
      [U.zhihan, -5, '18:41', '手機完全沒問題！重點是構圖跟光線，建議先看看日落前後的光線變化。'],
      [U.yating, -4, '20:20', '我想練人像，有沒有人願意當模特兒互拍？'],
      [U.ziqing, -4, '21:05', '我可以幫忙拍，最近也在學攝影後製。'],
      [U.yongqing, -3, '13:12', '後製推薦 Lightroom，免費的 Snapseed 也很好用。'],
      [U.xinyu, -3, '16:40', '上次光圈快門的基礎講座有人有筆記嗎？我那天沒來。'],
      [U.junjie, -2, '22:10', '我有拍照，晚點會放到社團的共用資料夾。'],
      [U.lisa, -2, '22:30', '社團人數好像滿了，之後的新活動還會開放嗎？'],
      [U.xiaohan, -1, '19:25', '作品互相點評的時間要不要固定？我覺得週日晚上比較好。'],
      [U.chengen, -1, '20:05', '週日晚上我可以，我來開一個共同相簿。'],
    ],
  ],
  [
    C.accounting,
    [
      [U.pinyu, -5, '20:00', '歡迎大家加入期中衝刺讀書會！目標是期中考前把初級會計 Ch1 到 Ch6 過一遍，每週三晚上線上共讀。'],
      [U.azhe, -5, '21:12', '我上學期修過經濟，但會計完全沒碰過，會不會跟不上？'],
      [U.pinyu, -5, '21:20', '不會，我們先從分錄開始，每章我都會整理一頁重點。'],
      [U.youchen, -4, '19:30', '我把 Ch1 的習題整理成表格放在共用資料夾了。'],
      [U.yongqing, -4, '20:45', '謝謝！Ch1 我做完了，但借貸方向還是有點混。'],
      [U.pinyu, -4, '21:00', '記住：資產和費用增加記在借方，負債、權益和收入增加記在貸方，就不容易亂。'],
      [U.junjie, -3, '14:00', '我之前修過會計學，可以幫忙看 Ch2 日記簿的範例。'],
      [U.xiaohan, -3, '16:30', '太好了，我正好卡在分類帳登錄那一段。'],
      [U.chengen, -2, '22:10', '我下課後通常八點才到家，趕得上共讀的開始時間嗎？'],
      [U.xinyu, -2, '22:35', '趕得上，晚到的話直接看共用文件的進度就好。'],
      [U.azhe, -1, '20:15', '這週進度是 Ch3，試算表那邊我還沒搞懂，下次共讀一起問。'],
      [U.pinyu, -1, '21:40', '好，八點半見，問題先寫在共用文件裡。'],
    ],
  ],
  [
    C.japanese,
    [
      [U.yuki, -5, '20:00', '日文口說練習社開始囉！每週三晚上七點半線上練習，說錯完全沒關係。'],
      [U.yating, -5, '20:20', '我是日文系大四，可以陪大家練敬語。'],
      [U.mia, -4, '21:05', '我英文比較好，想用英日交換練習，有人要嗎？'],
      [U.lisa, -4, '21:30', '我來！我日文大概 N3 程度，想練自我介紹。'],
      [U.xinyu, -3, '18:45', '我大一剛開始學，有什麼入門的練習建議嗎？'],
      [U.yuki, -3, '19:10', '先從「自己的一天」開始說，每句慢慢講，我們會一起修正發音。'],
      [U.youchen, -2, '20:30', '近期的日文口說 Café 夜是實體還是線上？'],
      [U.yuki, -2, '21:00', '那場在政大附近的咖啡廳，還沒報名的可以到活動頁選擇要不要參加。'],
      [U.yongqing, -1, '19:15', '我的 N2 聽解模擬題做完一回了，想跟人對答案。'],
      [U.junjie, -1, '22:00', '我每天背 20 個單字，效果還不錯。'],
      [U.xiaohan, -1, '22:20', '我也想加入每日打卡。'],
    ],
  ],
  [
    C.badminton,
    [
      [U.yanting, -6, '21:00', '歡迎新朋友！我們每週六早上九點在市立運動中心集合，程度不限，會先分組熱身。'],
      [U.xiaoyun, -6, '21:40', '我是初學者，可以去嗎？'],
      [U.yanting, -6, '21:50', '當然可以，我們都會先練基本功，有人帶你打。'],
      [U.demo, -5, '22:05', '我可以打雙打，最近單打比較多，剛好想練配合。'],
      [U.kevin, -4, '12:10', '近期的友誼賽取消了，那是改成週六加練雙打對吧？'],
      [U.yanting, -4, '12:30', '對，場地那天被借走了，改成週六早上加打一場，時間照舊。'],
      [U.boyu, -3, '19:20', '我週六要補修，可能會晚到半小時，先跟大家說一聲。'],
      [U.junjie, -3, '20:00', '沒問題，我們先打前面的循環賽。'],
      [U.lisa, -2, '21:15', '我的球拍線要換，有人推薦便宜又耐打的羽球線嗎？'],
      [U.xiaohan, -1, '18:00', '我覺得 BG80 挺好用的，入門價位很適合。'],
    ],
  ],
  [
    C.project,
    [
      [U.yuxiang, -6, '19:00', '大家好，我們的專題是一個給校園社團用的活動排程 App，我先開始做後端 API。'],
      [U.demo, -6, '19:30', '我負責前端流程和會議記錄，設計稿會用 Figma 來做。'],
      [U.guanting, -5, '20:15', '我可以負責 UI 原型，之前在黑客松做過類似的介面。'],
      [U.jiahao, -5, '21:00', '資料庫的部分我來定 schema，要用 PostgreSQL 還是 SQLite？'],
      [U.yuxiang, -5, '21:12', '先用 SQLite 開發，部署時再看要不要換。'],
      [U.boyu, -4, '19:40', '我可以做登入和權限，JWT 還是 session 有人有偏好嗎？'],
      [U.yongqing, -4, '20:05', '我比較擅長訪談，我們可以先找五個人聊聊。'],
      [U.demo, -3, '18:30', '訪談大綱我整理好了，放在共用資料夾，明天中午前請大家看一下。'],
      [U.guanting, -2, '22:20', '看過了，第三題建議拆成兩題，比較好回答。'],
      [U.yuxiang, -2, '22:40', '同意，改完我就更新到 Figma。'],
      [U.boyu, -1, '13:10', '登入流程的草稿我畫在白板上了，有空可以一起看。'],
      [U.demo, -1, '20:30', '近期的提案腦力激盪，記得帶自己想解決的校園問題來。'],
    ],
  ],
]

interface GoalSeed {
  community: number
  title: string
  description: string
  due_offset: number
  created_by: number
  created: When
  items: Array<[title: string, completed_by: number[]]>
}

const GOALS: GoalSeed[] = [
  {
    community: C.python,
    title: '八週完成 Python 入門',
    description: '每週一個主題，照順序練習並把程式碼放到共用資料夾。',
    due_offset: 21,
    created_by: U.jiahao,
    created: [-12, '20:00'],
    items: [
      ['變數、字串與型別', [U.jiahao, U.chengen, U.yongqing, U.junjie, U.xinyu]],
      ['條件判斷與迴圈', [U.jiahao, U.chengen, U.junjie]],
      ['函式與模組', [U.jiahao, U.yongqing]],
      ['list 與 dict 資料結構', [U.jiahao]],
      ['檔案讀寫與 CSV', []],
      ['例外處理與小專案', []],
    ],
  },
  {
    community: C.photo,
    title: '春季外拍行程：完成四場外拍',
    description: '依序完成四場主題外拍，每場結束後在相簿上傳至少五張作品。',
    due_offset: 28,
    created_by: U.zhihan,
    created: [-20, '19:00'],
    items: [
      ['華山文創園區外拍', [U.zhihan, U.ziqing, U.chengen]],
      ['大稻埕老街人像練習', [U.yating, U.xiaoyun]],
      ['淡水河岸日落構圖', []],
      ['九份山城夜拍', []],
    ],
  },
  {
    community: C.accounting,
    title: '期中考前完成初級會計 Ch1–Ch6',
    description: '期中考前把六個章節的重點與習題都過一遍，每完成一章就在進度表勾選。',
    due_offset: 18,
    created_by: U.pinyu,
    created: [-18, '20:30'],
    items: [
      ['Ch1 會計基本概念與分錄', [U.pinyu, U.azhe, U.youchen, U.chengen, U.yongqing, U.junjie, U.xiaohan]],
      ['Ch2 日記簿與分類帳', [U.pinyu, U.azhe, U.youchen, U.junjie]],
      ['Ch3 試算表與調整分錄', [U.pinyu, U.yongqing]],
      ['Ch4 財務報表編製', [U.pinyu]],
      ['Ch5 應收帳款與存貨', []],
      ['Ch6 固定資產與折舊', []],
    ],
  },
  {
    community: C.japanese,
    title: '日檢 N2 口說自主練習',
    description: '平日用一個月練習自我介紹與日常對話，每週在練習時段錄音一次。',
    due_offset: 14,
    created_by: U.yuki,
    created: [-10, '20:00'],
    items: [
      ['每週完成三次線上會話', [U.yuki, U.yating, U.lisa]],
      ['完成 N2 聽解模擬題一回', [U.yongqing, U.junjie]],
      ['錄製一分鐘自我介紹', [U.yating, U.lisa, U.youchen]],
      ['學會 50 個日常敬語表達', [U.yating]],
    ],
  },
  {
    community: C.badminton,
    title: '秋季循環賽：每人至少打滿六場',
    description: '每週六的練習都算數，每場結束後在聊天室回報比分，方便統計出場次數。',
    due_offset: 25,
    created_by: U.yanting,
    created: [-8, '21:00'],
    items: [
      ['暖身基本功：正手與反手挑球', [U.yanting, U.demo, U.xiaoyun, U.xiaohan]],
      ['雙打站位與輪轉練習', [U.demo, U.boyu, U.junjie]],
      ['週末友誼賽出賽三場', [U.demo]],
      ['每人記錄一次自己的失誤統計', []],
    ],
  },
  {
    community: C.project,
    title: '專題 App 第一版 MVP',
    description: '在兩個月內完成第一版可以操作的原型，並找至少五位同學做使用者測試。',
    due_offset: 24,
    created_by: U.yuxiang,
    created: [-9, '19:00'],
    items: [
      ['完成五位同學的使用者訪談', []],
      ['Figma 低保真原型', [U.guanting, U.yuxiang]],
      ['資料庫 schema 定稿', [U.jiahao, U.yuxiang]],
      ['登入與權限流程', [U.boyu]],
      ['第一版使用者測試', []],
    ],
  },
]

/** 社群、成員、入會申請／邀請、公告、聊天、目標（spec §4.6、§13.4）。 */
export function seedCommunities(db: MockDb): void {
  const ts = ([d, hhmm]: When): string => at(d, hhmm)

  for (const c of COMMUNITIES) {
    const created = ts(c.created)
    db.communities.push({
      id: c.id,
      name: c.name,
      avatar_url: `/demo/community-${c.id}.jpg`,
      category: c.category,
      description: c.description,
      goal_text: c.goal_text,
      max_members: c.max_members,
      visibility: c.visibility,
      invite_code: c.invite_code,
      creator_id: c.owner,
      created_at: created,
      updated_at: created,
    })

    for (const [category, name] of c.tags) {
      const tag = ensureTag(db, category, name)
      db.community_tags.push({ community_id: c.id, tag_id: tag.id })
    }

    for (const [user, role, joined] of c.members) {
      db.community_members.push({
        id: nextId('community_members', db),
        community_id: c.id,
        user_id: user,
        role,
        joined_at: ts(joined),
      })
    }
  }

  for (const j of JOIN_REQUESTS) {
    db.community_join_requests.push({
      id: nextId('community_join_requests', db),
      community_id: j.community,
      user_id: j.user,
      direction: j.direction,
      invited_by: j.invited_by,
      message: j.message,
      status: j.status,
      created_at: ts(j.created),
      resolved_at: j.resolved ? ts(j.resolved.at) : null,
      resolved_by: j.resolved ? j.resolved.by : null,
    })
  }

  for (const a of ANNOUNCEMENTS) {
    const created = ts(a.created)
    db.community_announcements.push({
      id: nextId('community_announcements', db),
      community_id: a.community,
      author_id: a.author,
      title: a.title,
      body: a.body,
      is_pinned: a.pinned,
      created_at: created,
      updated_at: created,
    })
  }

  for (const [communityId, messages] of CHAT) {
    for (const [sender, d, hhmm, body] of messages) {
      db.community_messages.push({
        id: nextId('community_messages', db),
        community_id: communityId,
        sender_id: sender,
        body,
        created_at: at(d, hhmm),
      })
    }
  }

  for (const g of GOALS) {
    const goalId = nextId('community_goals', db)
    db.community_goals.push({
      id: goalId,
      community_id: g.community,
      title: g.title,
      description: g.description,
      due_date: at(g.due_offset, '00:00').slice(0, 10),
      created_by: g.created_by,
      created_at: ts(g.created),
    })
    g.items.forEach(([title, completedBy], position) => {
      const itemId = nextId('goal_items', db)
      db.goal_items.push({ id: itemId, goal_id: goalId, title, position })
      for (const user of completedBy) {
        db.goal_item_completions.push({
          item_id: itemId,
          user_id: user,
          completed_at: at(-(1 + (position % 5)), '20:30'),
        })
      }
    })
  }
}
