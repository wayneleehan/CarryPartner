// Demo 人物 seed（spec §13.2、§13.4）：使用者、標籤、連結、邀請、封鎖、私訊、Badge、收藏。
// 只寫正規化欄位（spec §12.9.3）；跨表參照只用 ids.ts 的 U；時間一律用 at()；不用亂數。
import type {
  BadgeType,
  CollabMode,
  Grade,
  InvitationPurpose,
  ReportReason,
  ReportStatus,
  TagCategory,
  TagKind,
  TimeSlot,
} from '@/api/types'
import { addMinutes, at } from '../clock'
import { ensureTag, nextId } from '../db'
import { DEMO_PASSWORD, U } from '../ids'
import type { MockDb, UserRow } from '../schema'

// [類別, 名稱, 備註]：類別一定要和 PRESET_TAGS 的分類一致，否則 ensureTag 會建出另一個同名標籤
type Tag = [TagCategory, string, string?]

interface Person {
  id: number
  username: string
  nickname: string
  school: string
  department: string
  grade: Grade
  bio: string
  collab: CollabMode[]
  slots: TimeSlot[]
  /** 擁有（trait 也放這裡） */
  have: Tag[]
  /** 想學／想交流 */
  want: Tag[]
  /** 需求標籤（類別 need，kind want） */
  need: string[]
}

const PEOPLE: Person[] = [
  {
    id: U.demo,
    username: 'demo',
    nickname: '小咖哩',
    school: '國立政治大學',
    department: '資訊管理學系',
    grade: '大二',
    bio: '資管系大二，喜歡把上課筆記整理成大家看得懂的懶人包。平常打羽球、拍照，最近努力把 Python 學到能自己寫小工具。',
    collab: ['group', 'online'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '經濟學原理', '修過，期中 86 分'],
      ['skill', 'Excel', '樞紐分析、VLOOKUP 都會'],
      ['skill', '簡報設計', '系學會簡報做過三次'],
      ['interest', '攝影', '常用手機拍校園與生活'],
      ['sport', '羽球', '每週二固定打'],
      ['trait', '擅長報告'],
      ['trait', '很會統整筆記'],
    ],
    want: [
      ['skill', 'Python'],
      ['language', '日文'],
      ['course', '初級會計'],
      ['skill', '影片剪輯'],
    ],
    need: ['找讀書夥伴', '語言交換'],
  },
  {
    id: U.yuki,
    username: 'yuki',
    nickname: 'Yuki',
    school: '國立政治大學',
    department: '日本語文學系',
    grade: '大三',
    bio: '日文系大三，交換一學期回來後每天都想找人聊日文。喜歡咖啡和動漫，簡報也常被同學拜託幫忙順稿。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'flexible'],
    have: [
      ['language', '日文', '日本交換一學期，日檢 N1'],
      ['language', '英文', '多益 880'],
      ['interest', '咖啡'],
      ['interest', '動漫'],
      ['trait', '善於傾聽'],
      ['trait', '樂於分享'],
    ],
    want: [
      ['skill', '簡報設計', '想學更有層次的版面'],
      ['interest', '桌遊'],
    ],
    need: ['語言交換', '興趣交流'],
  },
  {
    id: U.boyu,
    username: 'boyu',
    nickname: '柏宇',
    school: '國立臺灣大學',
    department: '資訊工程學系',
    grade: '大三',
    bio: '資工系大三，寫過幾個 Python 專案，但經濟學讀得很吃力。平常打籃球、寫程式，希望能跟人交換一點經濟觀念。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'weekend_night'],
    have: [
      ['skill', 'Python', '寫過爬蟲與資料處理'],
      ['skill', 'Java'],
      ['skill', '網頁開發'],
      ['course', '資料結構', '修過，期末 A'],
      ['course', '程式設計'],
      ['sport', '籃球'],
      ['trait', '效率高'],
      ['trait', '執行力強'],
    ],
    want: [
      ['course', '經濟學原理', '想搞懂總經與個經的差別'],
      ['interest', '電影'],
    ],
    need: ['找分組組員'],
  },
  {
    id: U.pinyu,
    username: 'pinyu',
    nickname: '品妤',
    school: '國立政治大學',
    department: '會計學系',
    grade: '大二',
    bio: '會計系大二，正在為初級會計期中考努力，習慣用表格整理重點。做事有條理、準時守信，想找幾位認真的讀書夥伴。',
    collab: ['group', 'offline'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '初級會計', '修過，期中 92 分'],
      ['course', '統計學', '修過'],
      ['skill', '企劃撰寫', '社團財務報告寫過兩份'],
      ['interest', '閱讀'],
      ['trait', '準時守信'],
      ['trait', '細心'],
      ['trait', '有耐心'],
    ],
    want: [
      ['skill', 'Excel', '想把財報模板做得更快'],
      ['course', '財務管理'],
    ],
    need: ['找讀書夥伴', '考試準備'],
  },
  {
    id: U.ziqing,
    username: 'ziqing',
    nickname: '子晴',
    school: '輔仁大學',
    department: '大眾傳播學系',
    grade: '大三',
    bio: '大傳系大三，剪影片和拍 vlog 是我的日常，正在學攝影後製。想找人一起外拍，也可以幫忙看看影片腳本。',
    collab: ['offline', 'group'],
    slots: ['weekend_day', 'flexible'],
    have: [
      ['skill', '影片剪輯', '做過系上迎新短片'],
      ['skill', '攝影後製'],
      ['interest', '寫作'],
      ['interest', 'Podcast'],
      ['sport', '慢跑'],
      ['trait', '點子很多'],
      ['trait', '溝通協調'],
    ],
    want: [
      ['interest', '攝影', '想學人像與街拍'],
      ['skill', '網頁開發'],
    ],
    need: ['專案合作'],
  },
  {
    id: U.azhe,
    username: 'azhe',
    nickname: '阿哲',
    school: '國立政治大學',
    department: '經濟學系',
    grade: '大四',
    bio: '經濟系大四，準備明年考研究所，很樂意分享經濟學的念書方法。平常愛運動、看電影，講觀念時會盡量舉生活例子。',
    collab: ['one_on_one', 'offline'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '經濟學原理', '當過系上助教'],
      ['course', '個體經濟學'],
      ['course', '總體經濟學'],
      ['sport', '健身'],
      ['interest', '電影'],
      ['trait', '很會講笑話'],
      ['trait', '善於傾聽'],
    ],
    want: [
      ['skill', '資料分析'],
      ['interest', '閱讀'],
    ],
    need: ['觀念解說', '考試準備'],
  },
  {
    id: U.mia,
    username: 'mia',
    nickname: 'Mia',
    school: '東吳大學',
    department: '英文學系',
    grade: '大二',
    bio: '英文系大二，喜歡用英文跟不同國家的朋友聊天，也在學一點日文。想找人練英文簡報，也歡迎一起去看展。',
    collab: ['online', 'one_on_one'],
    slots: ['weekday_night', 'flexible'],
    have: [
      ['language', '英文', '多益 920'],
      ['language', '日文', 'N3 準備中'],
      ['interest', '旅行'],
      ['interest', '電影'],
      ['interest', '閱讀'],
      ['trait', '溝通協調'],
      ['trait', '點子很多'],
    ],
    want: [
      ['language', '韓文', '想看懂韓劇字幕'],
      ['interest', '烹飪'],
    ],
    need: ['語言交換'],
  },
  {
    id: U.xiaoyun,
    username: 'xiaoyun',
    nickname: '小芸',
    school: '國立臺北大學',
    department: '企業管理學系',
    grade: '大一',
    bio: '大一新生，剛從高中過來，什麼都想試試看。想找學長姐請教選課和社團，也很樂意幫忙整理筆記。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_day', 'flexible'],
    have: [
      ['course', '微積分', '高中先修過一些'],
      ['course', '管理學', '大一必修，成績 A-'],
      ['interest', '烹飪'],
      ['interest', '繪畫'],
      ['sport', '桌球'],
      ['trait', '有耐心'],
      ['trait', '樂於分享'],
    ],
    want: [
      ['course', '行銷管理'],
      ['skill', 'Excel'],
    ],
    need: ['活動夥伴'],
  },
  {
    id: U.kevin,
    username: 'kevin',
    nickname: 'Kevin',
    school: '國立臺灣大學',
    department: '財務金融學系',
    grade: '大三',
    bio: '財金系大三，對投資與數據分析有興趣，常在 Excel 裡做回測模型。喜歡玩桌遊，也希望找到一起做專題的夥伴。',
    collab: ['group', 'offline'],
    slots: ['weekend_night', 'weekday_night'],
    have: [
      ['skill', '資料分析', '做過股票回測'],
      ['course', '財務管理', '修過，期末 A-'],
      ['course', '統計學'],
      ['sport', '籃球'],
      ['interest', '桌遊'],
      ['trait', '執行力強'],
      ['trait', '點子很多'],
    ],
    want: [
      ['skill', 'UI/UX 設計', '想學介面草稿怎麼畫'],
      ['interest', '攝影'],
    ],
    need: ['專案合作'],
  },
  {
    id: U.xiaoyu,
    username: 'xiaoyu',
    nickname: '小魚',
    school: '國立臺北大學',
    department: '會計學系',
    grade: '大二',
    bio: '會計系大二，正在練習把會計分錄背熟，也想順便練習簡報。個性慢熱但很有耐心，適合一對一慢慢討論。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '中級會計', '修過，期中 78 分'],
      ['course', '民法概要'],
      ['interest', '閱讀'],
      ['sport', '游泳'],
      ['trait', '細心'],
      ['trait', '有耐心'],
    ],
    want: [
      ['skill', 'Excel', '想學樞紐分析'],
      ['interest', '咖啡'],
    ],
    need: ['找讀書夥伴'],
  },
  {
    id: U.guanting,
    username: 'guanting',
    nickname: '冠廷',
    school: '國立政治大學',
    department: '資訊科學系',
    grade: '碩士',
    bio: '資科所碩一，專長是後端開發，對黑客松和新創活動很有熱情。平常會接一些小專案，希望找到能一起做 side project 的朋友。',
    collab: ['group', 'online'],
    slots: ['weekend_day', 'flexible'],
    have: [
      ['skill', 'Java'],
      ['skill', '網頁開發'],
      ['skill', '機器學習'],
      ['course', '資料庫管理'],
      ['trait', '效率高'],
      ['trait', '執行力強'],
    ],
    want: [
      ['skill', 'UI/UX 設計'],
      ['skill', 'Figma'],
    ],
    need: ['專案合作', '找分組組員'],
  },
  {
    id: U.siyu,
    username: 'siyu',
    nickname: '思妤',
    school: '國立政治大學',
    department: '企業管理學系',
    grade: '大三',
    bio: '企管系大三，喜歡做行銷企劃，也很在意簡報的版面和節奏。做事認真，但有時會太追求完美，想找人一起互相督促。',
    collab: ['group', 'offline'],
    slots: ['weekend_day', 'weekday_night'],
    have: [
      ['skill', '企劃撰寫', '寫過三份行銷企劃'],
      ['course', '行銷管理', '修過，期中 91 分'],
      ['interest', '寫作'],
      ['language', '英文', '多益 850'],
      ['trait', '溝通協調'],
      ['trait', '細心'],
    ],
    want: [
      ['skill', 'Figma'],
      ['skill', 'UI/UX 設計'],
    ],
    need: ['專案合作'],
  },
  {
    id: U.youchen,
    username: 'youchen',
    nickname: '宥辰',
    school: '國立臺灣大學',
    department: '經濟學系',
    grade: '大二',
    bio: '經濟系大二，總體經濟的圖表看到頭痛，但很喜歡跟人討論時事。很會統整筆記，寫過不少讀書會的懶人包。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '總體經濟學', '修過，期中 82 分'],
      ['course', '經濟學原理'],
      ['course', '統計學'],
      ['interest', '桌遊'],
      ['trait', '很會統整筆記'],
      ['trait', '有耐心'],
    ],
    want: [
      ['skill', '資料分析'],
      ['interest', '閱讀'],
    ],
    need: ['筆記交流', '找讀書夥伴'],
  },
  {
    id: U.yating,
    username: 'yating',
    nickname: '雅婷',
    school: '輔仁大學',
    department: '日本語文學系',
    grade: '大四',
    bio: '日文系大四，正在準備日檢 N1，也在找人一起練會話。喜歡旅行和寫日記，是很好的聊天對象。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'flexible'],
    have: [
      ['language', '日文', '日檢 N1 準備中'],
      ['language', '英文'],
      ['interest', '旅行'],
      ['interest', '電影'],
      ['sport', '瑜珈'],
      ['trait', '善於傾聽'],
      ['trait', '樂於分享'],
    ],
    want: [
      ['language', '韓文'],
      ['interest', '烹飪'],
    ],
    need: ['語言交換'],
  },
  {
    id: U.jiahao,
    username: 'jiahao',
    nickname: '家豪',
    school: '東吳大學',
    department: '資訊管理學系',
    grade: '大三',
    bio: '資管系大三，寫 Python 寫了三年，最喜歡把爬蟲做成小工具。熱心助人，也很樂意在社群裡分享學習資源。',
    collab: ['group', 'online'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['skill', 'Python', '寫過爬蟲與自動化腳本'],
      ['skill', '資料分析'],
      ['course', '資料結構'],
      ['course', '資料庫管理'],
      ['sport', '慢跑'],
      ['trait', '樂於分享'],
      ['trait', '執行力強'],
    ],
    want: [
      ['skill', '機器學習'],
      ['sport', '網球'],
    ],
    need: ['找分組組員'],
  },
  {
    id: U.chengen,
    username: 'chengen',
    nickname: '承恩',
    school: '國立政治大學',
    department: '資訊管理學系',
    grade: '大一',
    bio: '資管系大一，剛開始學程式，常常在 debug 的時候懷疑人生。很想找學長姐一起寫小專案，也很歡迎一起吃飯聊天。',
    collab: ['one_on_one', 'offline'],
    slots: ['weekday_night'],
    have: [
      ['course', '程式設計', '修過，期中 76 分，努力中'],
      ['course', '資訊管理導論'],
      ['interest', '音樂'],
      ['interest', '吉他'],
      ['sport', '健身'],
      ['trait', '準時守信'],
      ['trait', '細心'],
    ],
    want: [
      ['skill', 'Python'],
      ['course', '資料結構'],
    ],
    need: ['技能學習'],
  },
  {
    id: U.yongqing,
    username: 'yongqing',
    nickname: '詠晴',
    school: '國立臺北大學',
    department: '統計學系',
    grade: '大二',
    bio: '統計系大二，喜歡用 R 畫圖，也常在資料裡找有趣的故事。個性細心，有耐心陪同學一步一步做分析。',
    collab: ['one_on_one', 'online'],
    slots: ['weekend_day', 'weekday_night'],
    have: [
      ['skill', 'R', '會用 ggplot2 畫圖'],
      ['skill', '資料分析'],
      ['course', '統計學', '修過，期末 95 分'],
      ['course', '微積分'],
      ['interest', '閱讀'],
      ['trait', '細心'],
      ['trait', '有耐心'],
    ],
    want: [
      ['skill', 'Python'],
      ['interest', '寫作'],
    ],
    need: ['找讀書夥伴'],
  },
  {
    id: U.yanting,
    username: 'yanting',
    nickname: '彥廷',
    school: '國立臺灣大學',
    department: '機械工程學系',
    grade: '大三',
    bio: '機械系大三，平常的休閒是打羽球和健身，球齡快十年。很會統整大家的時間，團練的時候最喜歡幫大家排時段。',
    collab: ['group', 'offline'],
    slots: ['weekend_day'],
    have: [
      ['sport', '羽球', '球齡快十年'],
      ['sport', '健身'],
      ['sport', '登山'],
      ['skill', 'Photoshop'],
      ['trait', '領導力'],
      ['trait', '溝通協調'],
    ],
    want: [
      ['sport', '網球'],
      ['interest', '桌遊'],
    ],
    need: ['活動夥伴'],
  },
  {
    id: U.zhihan,
    username: 'zhihan',
    nickname: '芷涵',
    school: '國立政治大學',
    department: '廣告學系',
    grade: '大二',
    bio: '廣告系大二，喜歡拍照和逛展，也常辦校園攝影活動。點子很多，很會把想法轉成有畫面的企劃。',
    collab: ['group', 'offline'],
    slots: ['weekend_day', 'flexible'],
    have: [
      ['interest', '攝影', '辦過校園攝影活動'],
      ['interest', '繪畫'],
      ['interest', '動漫'],
      ['language', '英文', '多益 830'],
      ['skill', '簡報設計', '廣告企劃簡報常做'],
      ['trait', '點子很多'],
      ['trait', '很會講笑話'],
    ],
    want: [
      ['skill', '影片剪輯'],
      ['language', '日文'],
    ],
    need: ['專案合作'],
  },
  {
    id: U.junjie,
    username: 'junjie',
    nickname: '俊傑',
    school: '東吳大學',
    department: '會計學系',
    grade: '大四',
    bio: '會計系大四，正在準備會計師考試，也想分享一些實習經驗。做事準時，講話有點冷，其實很會講笑話。',
    collab: ['one_on_one', 'online'],
    slots: ['weekday_night', 'weekend_day'],
    have: [
      ['course', '中級會計', '考過一次，已通過'],
      ['course', '財務管理'],
      ['sport', '桌球'],
      ['interest', '咖啡'],
      ['trait', '很會講笑話'],
      ['trait', '準時守信'],
    ],
    want: [
      ['skill', '資料分析'],
      ['language', '英文'],
    ],
    need: ['考試準備'],
  },
  {
    id: U.xinyu,
    username: 'xinyu',
    nickname: '欣妤',
    school: '輔仁大學',
    department: '英國語文學系',
    grade: '大一',
    bio: '英文系大一，剛從高中畢業，正在學韓文，也想交到語言交換的朋友。個性開朗，很會溝通協調，希望大學可以多認識新朋友。',
    collab: ['group', 'online'],
    slots: ['weekday_day', 'flexible'],
    have: [
      ['language', '英文', '多益 750'],
      ['language', '韓文', '自學半年，會基本對話'],
      ['interest', '音樂'],
      ['sport', '瑜珈'],
      ['trait', '溝通協調'],
      ['trait', '樂於分享'],
    ],
    want: [
      ['language', '日文'],
      ['interest', '電影'],
    ],
    need: ['語言交換'],
  },
  {
    id: U.lisa,
    username: 'lisa',
    nickname: 'Lisa',
    school: '國立政治大學',
    department: '國際經營與貿易學系',
    grade: '大三',
    bio: '國貿系大三，英文和日文都還在練，很喜歡出國和看展。很有執行力，喜歡規劃行程，也會主動幫忙分工。',
    collab: ['group', 'offline'],
    slots: ['weekend_day', 'weekday_night'],
    have: [
      ['language', '英文', '多益 890'],
      ['language', '日文', 'N4'],
      ['skill', '企劃撰寫'],
      ['skill', '簡報設計'],
      ['sport', '網球'],
      ['trait', '準時守信'],
      ['trait', '執行力強'],
    ],
    want: [
      ['skill', '資料分析'],
      ['interest', '繪畫'],
    ],
    need: ['活動夥伴'],
  },
  {
    id: U.yuxiang,
    username: 'yuxiang',
    nickname: '昱翔',
    school: '國立臺灣大學',
    department: '電機工程學系',
    grade: '碩士',
    bio: '電機所碩二，專題在做 App 後端和硬體串接，平常很忙但很樂意幫忙。帶隊能力不錯，也很在意團隊的分工與進度。',
    collab: ['group', 'online'],
    slots: ['weekday_night', 'weekend_night'],
    have: [
      ['skill', 'C++', '做過嵌入式專題'],
      ['skill', 'Python'],
      ['skill', '網頁開發'],
      ['course', '資料結構'],
      ['course', '程式設計'],
      ['interest', '電影'],
      ['trait', '領導力'],
      ['trait', '效率高'],
    ],
    want: [
      ['skill', '機器學習'],
      ['skill', 'UI/UX 設計'],
    ],
    need: ['專案合作', '找分組組員'],
  },
  {
    id: U.xiaohan,
    username: 'xiaohan',
    nickname: '筱涵',
    school: '國立臺北大學',
    department: '社會工作學系',
    grade: '大二',
    bio: '社工系大二，對公益和社區服務很有熱情，也很會傾聽別人的煩惱。喜歡慢跑，週末常在河堤散步。',
    collab: ['one_on_one', 'offline'],
    slots: ['weekend_day', 'flexible'],
    have: [
      ['sport', '慢跑'],
      ['sport', '瑜珈'],
      ['interest', '閱讀'],
      ['interest', '烹飪'],
      ['trait', '善於傾聽'],
      ['trait', '有耐心'],
    ],
    want: [
      ['course', '統計學'],
      ['language', '英文'],
    ],
    need: ['找讀書夥伴'],
  },
  {
    id: U.haoyu,
    username: 'haoyu',
    nickname: '浩宇',
    school: '國立政治大學',
    department: '財務管理學系',
    grade: '大三',
    bio: '財管系大三，平常喜歡打電動和看財經新聞。想找人一起討論投資，也很歡迎一起玩遊戲。',
    collab: ['group', 'online'],
    slots: ['weekend_night'],
    have: [
      ['course', '財務管理'],
      ['course', '總體經濟學'],
      ['interest', '桌遊'],
      ['sport', '籃球'],
      ['trait', '很會講笑話'],
      ['trait', '點子很多'],
    ],
    want: [
      ['skill', '資料分析'],
      ['course', '統計學'],
    ],
    need: ['活動夥伴'],
  },
]

/** 年齡：1–19 號依 ID 由舊到新；20–25 號在最近 3 天內註冊（「最近加入」頭像牆）。 */
function joinedAt(id: number): string {
  if (id <= 19) return at(-(120 - id * 5), '09:30')
  const recent: Record<number, [number, string]> = {
    20: [-2, '09:12'],
    21: [-2, '11:40'],
    22: [-2, '13:05'],
    23: [-2, '15:30'],
    24: [-2, '18:20'],
    25: [-2, '20:10'],
  }
  const [day, hhmm] = recent[id]
  return at(day, hhmm)
}

/** id 20、23 若照公式會和 4、7 號人物共用不同性別的照片，改用沒人用的 12、15 號。 */
const AVATAR_OVERRIDE: Record<number, number> = { 20: 12, 23: 15 }

/** 頭像：id % 3 !== 0 才有 `/demo/avatar-NN.jpg`（NN＝((id-1) % 16)+1，少數例外見 AVATAR_OVERRIDE），其餘 null（字首頭像）。 */
function avatarFor(id: number): string | null {
  if (id % 3 === 0) return null
  const nn = AVATAR_OVERRIDE[id] ?? ((id - 1) % 16) + 1
  return `/demo/avatar-${nn < 10 ? `0${nn}` : nn}.jpg`
}

function linkTag(db: MockDb, userId: number, tag: Tag, kind: TagKind, createdAt: string): void {
  const [category, name, note = ''] = tag
  const row = ensureTag(db, category, name)
  db.user_tags.push({
    id: nextId('user_tags', db),
    user_id: userId,
    tag_id: row.id,
    kind,
    note,
    created_at: createdAt,
  })
}

/** 已接受或拒絕的歷史邀請（accepted 會同時建立連結）。 */
interface HistoryInvite {
  from: number
  to: number
  purpose: InvitationPurpose
  message: string
  status: 'accepted' | 'declined'
  postId: number | null
  sent: [number, string]
  responded: [number, string]
}

const HISTORY: HistoryInvite[] = [
  { from: 2, to: U.demo, purpose: 'skill', message: '看到你的 Excel 與簡報排版都很強，想找你交換一下，我可以陪你練日文口說！', status: 'accepted', postId: null, sent: [-34, '20:10'], responded: [-33, '09:30'] },
  { from: U.azhe, to: U.demo, purpose: 'course', message: '經濟學原理的彈性觀念可以一起討論，我有一些筆記可以分享。', status: 'accepted', postId: null, sent: [-28, '14:00'], responded: [-27, '18:20'] },
  { from: U.mia, to: U.demo, purpose: 'interest', message: '看到你也喜歡攝影和旅行，要不要認識一下？', status: 'accepted', postId: null, sent: [-19, '21:30'], responded: [-18, '08:50'] },
  { from: U.xiaoyun, to: U.demo, purpose: 'course', message: '學長你好，我是大一新生，想請教怎麼跟上微積分的進度。', status: 'accepted', postId: null, sent: [-12, '16:45'], responded: [-11, '12:10'] },
  { from: U.lisa, to: U.azhe, purpose: 'course', message: '阿哲學長，聽說你的總經很好，可以請教一下嗎？', status: 'accepted', postId: null, sent: [-1, '11:20'], responded: [-1, '19:00'] },
  { from: U.demo, to: U.youchen, purpose: 'course', message: '想找人一起練統計的題目，有興趣嗎？', status: 'declined', postId: null, sent: [-9, '22:10'], responded: [-8, '10:00'] },
  { from: U.chengen, to: U.yating, purpose: 'skill', message: '學姐，可以請教日文自學的方法嗎？', status: 'declined', postId: null, sent: [-6, '19:40'], responded: [-5, '21:15'] },
]

/** 目前待回覆的邀請（同一對使用者最多一筆 pending）。 */
const PENDING: Array<{ from: number; to: number; purpose: InvitationPurpose; message: string; postId: number | null; sent: [number, string] }> = [
  { from: 9, to: U.demo, purpose: 'course', message: '在貼文看到你的統計小考題型討論，我也在準備，想一起對題目！', postId: 11, sent: [-1, '21:05'] },
  { from: 10, to: U.demo, purpose: 'skill', message: '想請教 Excel 樞紐分析，之後可以幫你整理會計的分錄筆記。', postId: null, sent: [-2, '20:20'] },
  { from: U.demo, to: U.guanting, purpose: 'project', message: '看到你在找後端組員，我正在做 App 原型，有興趣聊聊嗎？', postId: 15, sent: [-2, '19:40'] },
]

/** 未透過邀請建立的既有連結（a < b）。 */
const OTHER_CONNECTIONS: Array<[number, number, InvitationPurpose, number, string]> = [
  [2, 14, 'skill', -22, '13:00'],
  [2, 21, 'interest', -1, '18:00'],
  [3, 15, 'skill', -25, '20:00'],
  [3, 23, 'project', -1, '10:30'],
  [4, 10, 'course', -27, '09:00'],
  [4, 20, 'course', -2, '10:30'],
  [5, 7, 'interest', -21, '17:40'],
  [5, 19, 'interest', -17, '11:00'],
  [6, 13, 'course', -24, '20:30'],
  [7, 14, 'skill', -15, '21:00'],
  [7, 21, 'other', -1, '19:30'],
  [8, 24, 'other', -1, '10:00'],
  [9, 13, 'course', -19, '16:00'],
  [9, 23, 'project', -1, '12:00'],
  [11, 16, 'skill', -12, '17:00'],
  [12, 22, 'event', -1, '14:00'],
  [12, 23, 'project', -1, '09:30'],
  [13, 17, 'course', -8, '19:00'],
  [15, 16, 'skill', -20, '20:10'],
  [17, 22, 'course', -1, '11:40'],
  [18, 20, 'interest', -1, '18:30'],
  [18, 24, 'other', -1, '16:00'],
]

/** 私訊：[寄件者, 收件者, 內容, 日偏移, HH:mm, 收件者是否已讀]。 */
const MESSAGES: Array<[number, number, string, number, string, boolean]> = [
  // Yuki 10 則（最後 2 則對方傳來、未讀）
  [U.demo, 2, 'Yuki 你好！上次說要找人練日文口說，這週三晚上還有空嗎？', -5, '20:05', true],
  [2, U.demo, '有呀！這週三晚上我都可以～你想練哪個主題？', -5, '20:11', true],
  [U.demo, 2, '我想練點餐、問路，還有用日文做自我介紹，比較不會卡住。', -5, '20:15', true],
  [2, U.demo, '好！那我們就以「日本旅行」當主題，我先整理幾組單字給你。', -4, '13:40', true],
  [U.demo, 2, '太好了，謝謝你！我可以幫你把期末報告的簡報版面順一下，當作交換。', -4, '14:02', true],
  [2, U.demo, '真的嗎！我的投影片一直很醜，那就拜託你啦！', -3, '21:30', true],
  [U.demo, 2, '沒問題，明天先看你的草稿。這週順便把 N3 的文法整理成表格吧。', -3, '21:48', true],
  [U.demo, 2, '表格我整理好了，你可以先拿去用。', -2, '19:20', true],
  [2, U.demo, '小咖哩，我明天下午要去圖書館練口說，要一起嗎？', -1, '20:31', false],
  [2, U.demo, '還有你之前提到的 Excel 樞紐分析，我也想請教一下！', -1, '20:33', false],
  // 阿哲 6 則（全部已讀）
  [U.azhe, U.demo, '小咖哩，你那份經濟學原理的筆記我看了，整理得很清楚，讚。', -4, '22:10', true],
  [U.demo, U.azhe, '謝謝學長！我最近卡在彈性那一章，可以請你講一次嗎？', -4, '22:18', true],
  [U.azhe, U.demo, '可以呀，這週六下午我在圖書館，講完一起吃個飯。', -3, '19:05', true],
  [U.demo, U.azhe, '好！那就週六見，我會帶上次那份習題。', -3, '19:12', true],
  [U.azhe, U.demo, '過幾天晚上我辦了一場經濟學原理期中複習會，你有空可以來。', -2, '10:30', true],
  [U.demo, U.azhe, '收到！我先看看行事曆，有空就去報名。', -2, '10:44', true],
  // Mia 8 則（最後 1 則對方傳來、未讀）
  [U.demo, U.mia, 'Mia 你好，看你的興趣有閱讀和旅行，最近有在看什麼書嗎？', -5, '18:20', true],
  [U.mia, U.demo, '最近在看村上春樹的短篇，超好看！你呢？', -5, '18:40', true],
  [U.demo, U.mia, '我最近在看科技新聞，還在找英文聽力的素材。', -5, '19:02', true],
  [U.mia, U.demo, '推薦你 TED 或 BBC Learning English，很適合練聽力。', -4, '21:10', true],
  [U.demo, U.mia, '謝謝！我之後把你推薦的連結整理進筆記裡。', -4, '21:15', true],
  [U.mia, U.demo, '對了，我下週英文課要做簡報，你願不願意幫我看投影片排版？', -3, '12:00', true],
  [U.demo, U.mia, '可以呀！我很會排版，把草稿傳來就好。', -3, '12:30', true],
  [U.mia, U.demo, '太好了！我晚點把檔案傳給你，你這週末有空嗎？', -1, '22:05', false],
  // 浩宇 2 則（封鎖前的舊訊息，已讀）
  [U.haoyu, U.demo, '小咖哩，上次你說的財務報表模板可以分享給我嗎？', -20, '21:00', true],
  [U.demo, U.haoyu, '可以呀，我晚點傳給你。', -20, '21:30', true],
]

/** Badge：[送出者, 收件者, 類型, 日偏移, HH:mm, 是否被收件者隱藏]。送出者必須與收件者已連結。 */
const BADGES: Array<[number, number, BadgeType, number, string, boolean]> = [
  // demo 收到的 5 個（spec §13.2）
  [2, U.demo, 'explainer', -26, '20:40', false],
  [2, U.demo, 'presenter', -22, '21:10', false],
  [U.azhe, U.demo, 'reliable', -15, '18:30', false],
  [U.mia, U.demo, 'communicator', -9, '12:05', false],
  [U.xiaoyun, U.demo, 'helpful', -4, '16:20', true],
  // 其他使用者之間
  [14, 2, 'helpful', -20, '10:10', false],
  [21, 2, 'communicator', -1, '20:00', false],
  [15, 3, 'efficient', -24, '11:30', false],
  [23, 3, 'leader', -1, '11:00', false],
  [3, 15, 'meticulous', -10, '20:20', false],
  [20, 4, 'humorous', -1, '16:00', false],
  [10, 4, 'reliable', -12, '17:40', false],
  [4, 10, 'explainer', -8, '19:15', false],
  [7, 5, 'communicator', -20, '16:30', false],
  [19, 5, 'creative', -16, '11:00', false],
  [13, 6, 'explainer', -13, '15:25', false],
  [22, 6, 'communicator', -1, '21:10', false],
  [14, 7, 'humorous', -14, '20:45', false],
  [21, 7, 'helpful', -1, '20:00', false],
  [24, 8, 'communicator', -1, '10:30', false],
  [8, 24, 'helpful', -1, '11:00', false],
  [13, 9, 'presenter', -14, '21:30', false],
  [23, 9, 'leader', -1, '12:30', false],
  [16, 11, 'meticulous', -12, '17:15', false],
  [11, 16, 'efficient', -10, '08:55', false],
  [17, 13, 'reliable', -7, '13:20', false],
  [13, 17, 'meticulous', -7, '19:50', false],
  [12, 22, 'helpful', -1, '15:00', false],
  [18, 20, 'reliable', -1, '19:00', false],
  [20, 18, 'efficient', -1, '20:00', false],
  [18, 24, 'humorous', -1, '17:00', false],
]

/** 收藏人物：[收藏者, 被收藏者, 日偏移, HH:mm]。 */
const SAVED: Array<[number, number, number, string]> = [
  [U.demo, U.boyu, -10, '20:00'],
  [U.demo, U.ziqing, -6, '21:15'],
  [4, 20, -1, '10:00'],
  [7, 14, -9, '18:10'],
  [15, 3, -5, '13:40'],
  [13, 17, -3, '09:30'],
  [22, 6, -1, '15:00'],
  [18, 24, -1, '16:20'],
  [16, 11, -7, '11:50'],
  [21, 2, -1, '12:00'],
]

/** 封鎖：[封鎖者, 被封鎖者, 日偏移, HH:mm]。demo 封鎖 浩宇（spec §13.2）。 */
const BLOCKS: Array<[number, number, number, string]> = [[U.demo, U.haoyu, -1, '21:00']]

function seedUsers(db: MockDb): void {
  for (const p of PEOPLE) {
    const created = joinedAt(p.id)
    const row: UserRow = {
      id: p.id,
      username: p.username,
      email: `${p.username}@demo.curry.tw`,
      password: DEMO_PASSWORD,
      nickname: p.nickname,
      avatar_url: avatarFor(p.id),
      school: p.school,
      department: p.department,
      grade: p.grade,
      bio: p.bio,
      collab_modes: [...p.collab],
      time_slots: [...p.slots],
      is_active: true,
      created_at: created,
      updated_at: created,
    }
    db.users.push(row)
    for (const tag of p.have) linkTag(db, p.id, tag, 'have', created)
    for (const tag of p.want) linkTag(db, p.id, tag, 'want', created)
    for (const name of p.need) linkTag(db, p.id, ['need', name], 'want', created)
  }
}

function seedInvitations(db: MockDb): void {
  for (const h of HISTORY) {
    const sentAt = at(h.sent[0], h.sent[1])
    const respondedAt = at(h.responded[0], h.responded[1])
    const id = nextId('invitations', db)
    db.invitations.push({
      id,
      sender_id: h.from,
      receiver_id: h.to,
      purpose: h.purpose,
      message: h.message,
      status: h.status,
      post_id: h.postId,
      created_at: sentAt,
      responded_at: respondedAt,
    })
    if (h.status === 'accepted') {
      db.connections.push({
        id: nextId('connections', db),
        user_a_id: Math.min(h.from, h.to),
        user_b_id: Math.max(h.from, h.to),
        purpose: h.purpose,
        invitation_id: id,
        created_at: respondedAt,
      })
    }
  }
  for (const p of PENDING) {
    db.invitations.push({
      id: nextId('invitations', db),
      sender_id: p.from,
      receiver_id: p.to,
      purpose: p.purpose,
      message: p.message,
      status: 'pending',
      post_id: p.postId,
      created_at: at(p.sent[0], p.sent[1]),
      responded_at: null,
    })
  }
}

function seedConnections(db: MockDb): void {
  for (const [a, b, purpose, day, hhmm] of OTHER_CONNECTIONS) {
    db.connections.push({
      id: nextId('connections', db),
      user_a_id: Math.min(a, b),
      user_b_id: Math.max(a, b),
      purpose,
      invitation_id: null,
      created_at: at(day, hhmm),
    })
  }
}

function seedMessages(db: MockDb): void {
  for (const [from, to, body, day, hhmm, readByReceiver] of MESSAGES) {
    const sentAt = at(day, hhmm)
    db.messages.push({
      id: nextId('messages', db),
      sender_id: from,
      receiver_id: to,
      body,
      created_at: sentAt,
      read_at: readByReceiver ? addMinutes(sentAt, 3) : null,
    })
  }
}

function seedBlocksBadgesSaved(db: MockDb): void {
  for (const [blocker, blocked, day, hhmm] of BLOCKS) {
    db.blocks.push({
      id: nextId('blocks', db),
      blocker_id: blocker,
      blocked_id: blocked,
      created_at: at(day, hhmm),
    })
  }
  for (const [giver, receiver, type, day, hhmm, hidden] of BADGES) {
    db.badges.push({
      id: nextId('badges', db),
      receiver_id: receiver,
      giver_id: giver,
      badge_type: type,
      hidden,
      created_at: at(day, hhmm),
    })
  }
  for (const [user, target, day, hhmm] of SAVED) {
    db.saved_users.push({ user_id: user, target_id: target, created_at: at(day, hhmm) })
  }
}

// 檢舉（管理後台用）：id 遞增；被檢舉者都不是 demo 的好友，避免影響既有情境。
function seedReports(db: MockDb): void {
  const rows: Array<[number, number, ReportReason, string, ReportStatus, number, string]> = [
    [U.yuki, U.siyu, 'spam', '一直私訊貼廣告連結', 'open', -3, '09:10'],
    [U.boyu, U.siyu, 'harassment', '多次在社群留言攻擊別人', 'open', -2, '20:30'],
    [U.pinyu, U.kevin, 'fake', '頭像與個人簡介疑似盜用他人資料', 'open', -1, '14:05'],
    [U.yuki, U.youchen, 'inappropriate', '', 'dismissed', -5, '11:00'],
  ]
  for (const [reporter, target, reason, detail, status, day, hhmm] of rows) {
    const resolved = status !== 'open'
    db.reports.push({
      id: nextId('reports', db),
      reporter_id: reporter,
      target_user_id: target,
      reason,
      detail,
      status,
      created_at: at(day, hhmm),
      resolved_at: resolved ? at(day + 1, '10:00') : null,
      resolved_by: resolved ? U.demo : null,
      resolution_note: resolved ? '內容沒有違規，略過' : '',
    })
  }
}

/** 覆寫 F07 stub：寫入 25 位使用者（含 demo）與人物相關資料。直接 push row，所有 id 固定或連號。 */
export function seedPeople(db: MockDb): void {
  seedUsers(db)
  seedInvitations(db)
  seedConnections(db)
  seedMessages(db)
  seedBlocksBadgesSaved(db)
  seedReports(db)
}
