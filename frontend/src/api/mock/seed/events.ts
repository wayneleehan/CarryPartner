// Seed：活動、活動標籤、RSVP、行事曆自訂項目、交流紀錄（spec §4.7、§13.2、§13.4）。
// 時間一律用 at() 相對今天（台北時間），不用亂數，結果確定。
// 讀取 db 的社群成員與連結列（seedCommunities、seedPeople 已先寫入）來決定私密社群的 RSVP 與其他使用者的交流紀錄；
// 不 import 其他 seed 檔。所有寫入都明確傳入 db。
import type { EventStatus, EventType, RsvpStatus, TagCategory } from '@/api/types'
import { addMinutes, at } from '../clock'
import { ensureTag, nextId } from '../db'
import { C, E, U } from '../ids'
import type { CalendarEntryRow, EventRow, MockDb } from '../schema'

type Hm = string

interface Plan {
  id: number
  community: number | null
  host: number
  title: string
  description: string
  type: EventType
  /** 相對今天的天數（負數＝已過去）。 */
  day: number
  from: Hm
  to: Hm
  location: string
  online_url?: string
  cover: string | null
  capacity: number
  status?: EventStatus
  /** 報名截止（相對天數＋HH:mm）；未指定則為開始前 2 小時。 */
  deadline?: [number, Hm]
  /** created_at 的相對天數。 */
  created: number
  tags: Array<[TagCategory, string]>
  /** 主辦人固定為 going，不必列出。 */
  rsvps: Array<[number, RsvpStatus]>
  /** 私密社群：主辦人以外的 RSVP 由社群成員決定（最後一位為 maybe）。 */
  fromMembers?: boolean
}

const cover = (n: number): string => `/demo/cover-${String(n).padStart(2, '0')}.jpg`

const PLANS: Plan[] = [
  {
    id: E.pyWorkshop,
    community: C.python,
    host: U.jiahao,
    title: 'Python 爬蟲實作工作坊',
    description:
      '從 requests 抓取靜態網頁開始，用 BeautifulSoup 整理表格資料，最後存成 CSV。每個步驟都現場帶著寫，適合已經學過基本語法、想做第一支爬蟲的同學。請自備筆電並先安裝 Python 3.12。',
    type: 'study',
    day: 3,
    from: '19:00',
    to: '21:00',
    location: '公館 共學空間 A 區',
    cover: cover(3),
    capacity: 20,
    created: -12,
    tags: [
      ['skill', 'Python'],
      ['skill', '資料分析'],
    ],
    rsvps: [
      [U.demo, 'going'],
      [U.mia, 'going'],
      [U.zhihan, 'going'],
      [U.kevin, 'going'],
      [U.chengen, 'going'],
      [U.yongqing, 'going'],
      [U.yanting, 'going'],
      [U.lisa, 'going'],
      [U.xinyu, 'maybe'],
    ],
  },
  {
    id: E.jpCafe,
    community: C.japanese,
    host: U.yuki,
    title: '日文口說 Café 夜',
    description:
      '每人輪流用日文介紹自己，聊聊最近看的日劇或動漫，大家互相糾正發音。初級到 N3 程度都歡迎，點一杯飲料即可，不另外收費。',
    type: 'language',
    day: 3,
    from: '20:00',
    to: '21:30',
    location: '師大路咖啡館二樓',
    cover: cover(2),
    capacity: 12,
    created: -9,
    tags: [
      ['language', '日文'],
      ['interest', '咖啡'],
    ],
    rsvps: [
      [U.demo, 'going'],
      [U.azhe, 'going'],
      [U.xinyu, 'going'],
      [U.yating, 'going'],
      [U.mia, 'going'],
      [U.chengen, 'going'],
      [U.lisa, 'maybe'],
    ],
  },
  {
    id: E.badmintonDoubles,
    community: C.badminton,
    host: U.yanting,
    title: '週末羽球雙打',
    description:
      '四人一組、兩組輪流雙打，程度約中階（能穩定過網、會基本殺球）。場地費 AA 制，每人約 120 元。名額已滿，之後的場次會另外開團。',
    type: 'sport',
    day: 5,
    from: '10:00',
    to: '12:00',
    location: '大安運動中心 羽球場 2 號場',
    cover: null,
    capacity: 4,
    created: -6,
    tags: [['sport', '羽球']],
    rsvps: [
      [U.lisa, 'going'],
      [U.xinyu, 'going'],
      [U.yating, 'going'],
    ],
  },
  {
    id: E.photoWalk,
    community: C.photo,
    host: U.zhihan,
    title: '華山文創園區攝影外拍',
    description:
      '下午沿著華山園區的紅磚與鐵件結構拍人文與建築，結束前在大院集合互看作品。手機、類單眼或單眼都可以，現場會分享基本構圖練習。活動不收費。',
    type: 'interest',
    day: 6,
    from: '14:00',
    to: '17:00',
    location: '華山文創園區（台北市中正區）',
    cover: cover(6),
    capacity: 15,
    created: -5,
    tags: [
      ['interest', '攝影'],
      ['skill', '攝影後製'],
    ],
    rsvps: [
      [U.chengen, 'going'],
      [U.yongqing, 'going'],
      [U.lisa, 'going'],
      [U.xiaohan, 'going'],
      [U.yating, 'maybe'],
    ],
  },
  {
    id: E.projectBrainstorm,
    community: C.project,
    host: U.demo,
    title: '專題提案腦力激盪',
    description:
      '針對期末專題 App 的三個題目快速評估，每組用便利貼列出使用情境與痛點，最後投票決定要做哪一個。只限專題開發夥伴成員參加，請先準備一個你最在意的使用情境。',
    type: 'project',
    day: 8,
    from: '19:00',
    to: '21:00',
    location: '政治大學 達觀樓 討論室 2',
    cover: cover(9),
    capacity: 10,
    created: -3,
    tags: [
      ['skill', '企劃撰寫'],
      ['skill', 'Figma'],
    ],
    rsvps: [],
    fromMembers: true,
  },
  {
    id: E.econReview,
    community: null,
    host: U.azhe,
    title: '經濟學原理期中複習會',
    description:
      '整理第 1 到第 4 章的供需與彈性觀念，阿哲會先把常考題型整理成講義，現場一題一題對答案。適合即將期中考、想找人討論的同學，歡迎自備計算機。',
    type: 'study',
    day: 4,
    from: '18:30',
    to: '20:30',
    location: '政治大學 商學院 討論室',
    cover: null,
    capacity: 30,
    deadline: [-1, '23:59'],
    created: -8,
    tags: [
      ['course', '經濟學原理'],
      ['course', '個體經濟學'],
    ],
    rsvps: [
      [U.youchen, 'going'],
      [U.boyu, 'going'],
      [U.kevin, 'going'],
      [U.junjie, 'going'],
      [U.lisa, 'going'],
      [U.yongqing, 'maybe'],
    ],
  },
  {
    id: E.pyBasics,
    community: C.python,
    host: U.jiahao,
    title: 'Python 基礎語法共學',
    description:
      '第一次共學從變數、條件判斷與迴圈開始，大家用同一份 notebook 寫小練習，最後互相檢查程式碼。活動已結束，內容是後續課程的起點。',
    type: 'study',
    day: -7,
    from: '19:00',
    to: '21:00',
    location: '政治大學 綜合院館 303 教室',
    cover: cover(11),
    capacity: 20,
    created: -25,
    tags: [
      ['skill', 'Python'],
      ['course', '程式設計'],
    ],
    rsvps: [
      [U.demo, 'going'],
      [U.boyu, 'going'],
      [U.youchen, 'going'],
      [U.chengen, 'going'],
      [U.yongqing, 'going'],
      [U.zhihan, 'maybe'],
    ],
  },
  {
    id: E.photoBasics,
    community: C.photo,
    host: U.zhihan,
    title: '攝影基礎：光圈與快門',
    description:
      '從光圈、快門速度與 ISO 的關係講起，示範如何用手動模式拍出想要的景深與動態。課後到校園做十分鐘實拍練習。活動已結束。',
    type: 'interest',
    day: -14,
    from: '14:00',
    to: '16:00',
    location: '政治大學 傳播學院 攝影教室',
    cover: cover(12),
    capacity: 20,
    created: -30,
    tags: [['interest', '攝影']],
    rsvps: [
      [U.yating, 'going'],
      [U.lisa, 'going'],
      [U.chengen, 'going'],
      [U.xiaohan, 'going'],
      [U.yongqing, 'maybe'],
    ],
  },
  {
    id: E.kanaCrash,
    community: C.japanese,
    host: U.yuki,
    title: '日文五十音速成',
    description:
      '用一個半小時把平假名與片假名的發音和筆順過一遍，最後做一輪角色扮演式的自我介紹。給剛入門的同學當複習，活動已結束。',
    type: 'language',
    day: -3,
    from: '19:00',
    to: '20:30',
    location: '政治大學 外語學院 B204 教室',
    cover: null,
    capacity: 15,
    created: -10,
    tags: [['language', '日文']],
    rsvps: [
      [U.yating, 'going'],
      [U.xinyu, 'going'],
      [U.xiaohan, 'going'],
      [U.mia, 'going'],
      [U.chengen, 'maybe'],
    ],
  },
  {
    id: E.badmintonFriendly,
    community: C.badminton,
    host: U.yanting,
    title: '羽球友誼賽',
    description:
      '社團友誼賽原本預計以隨機配對進行三局兩勝。因場地臨時調整，本場已取消，之後會另外開團。',
    type: 'sport',
    day: 7,
    from: '15:00',
    to: '17:00',
    location: '大安運動中心 羽球場 4 號場',
    cover: null,
    capacity: 12,
    status: 'cancelled',
    created: -4,
    tags: [['sport', '羽球']],
    rsvps: [
      [U.xiaohan, 'going'],
      [U.chengen, 'maybe'],
    ],
  },
]

function addEntry(db: MockDb, e: Omit<CalendarEntryRow, 'id' | 'created_at'>): void {
  db.calendar_entries.push({ id: nextId('calendar_entries', db), created_at: at(-2, '09:00'), ...e })
}

function memberIds(db: MockDb, communityId: number): number[] {
  return db.community_members
    .filter((m) => m.community_id === communityId)
    .map((m) => m.user_id)
    .sort((a, b) => a - b)
}

export function seedEvents(db: MockDb): void {
  for (const p of PLANS) {
    const start = at(p.day, p.from)
    const row: EventRow = {
      id: p.id,
      community_id: p.community,
      host_id: p.host,
      title: p.title,
      description: p.description,
      event_type: p.type,
      start_at: start,
      end_at: at(p.day, p.to),
      location: p.location,
      online_url: p.online_url ?? '',
      cover_url: p.cover,
      capacity: p.capacity,
      rsvp_deadline: p.deadline ? at(p.deadline[0], p.deadline[1]) : addMinutes(start, -120),
      status: p.status ?? 'active',
      created_at: at(p.created, '20:00'),
      updated_at: at(p.created, '21:00'),
    }
    db.events.push(row)

    for (const [category, name] of p.tags) {
      const tag = ensureTag(db, category, name)
      db.event_tags.push({ event_id: p.id, tag_id: tag.id })
    }

    const rsvps = new Map<number, RsvpStatus>([[p.host, 'going']])
    for (const [userId, status] of p.rsvps) rsvps.set(userId, status)
    if (p.fromMembers && p.community !== null) {
      const others = memberIds(db, p.community).filter((userId) => userId !== p.host)
      others.forEach((userId, i) => rsvps.set(userId, i === others.length - 1 ? 'maybe' : 'going'))
    }
    for (const [userId, status] of rsvps) {
      db.event_rsvps.push({ event_id: p.id, user_id: userId, status, updated_at: at(p.created + 2, '18:00') })
    }
  }

  // demo 的自訂行程（§13.4）：C3 與 E1、E2 重疊；C4 與 E4 重疊。
  addEntry(db, {
    user_id: U.demo,
    title: '初會第三章習題',
    kind: 'study',
    start_at: at(1, '14:00'),
    end_at: at(1, '16:00'),
    location: '政治大學 圖書館 3 樓',
    note: '',
    partner_id: null,
  })
  addEntry(db, {
    user_id: U.demo,
    title: 'Python 刷題',
    kind: 'study',
    start_at: at(2, '20:00'),
    end_at: at(2, '22:00'),
    location: '宿舍',
    note: '把 LeetCode 的字串題補完。',
    partner_id: null,
  })
  addEntry(db, {
    user_id: U.demo,
    title: '和 Yuki 日文／簡報交換',
    kind: 'exchange',
    start_at: at(3, '19:30'),
    end_at: at(3, '20:30'),
    location: '圖書館討論室',
    note: '她教我日文敬語，我幫她看簡報結構。',
    partner_id: U.yuki,
  })
  addEntry(db, {
    user_id: U.demo,
    title: '和阿哲討論經濟學',
    kind: 'exchange',
    start_at: at(6, '15:00'),
    end_at: at(6, '16:00'),
    location: '政大綜合院館 咖啡區',
    note: '',
    partner_id: U.azhe,
  })

  // 其他使用者的自訂行程（3–5 筆）。
  addEntry(db, {
    user_id: U.boyu,
    title: '資料結構讀書時間',
    kind: 'study',
    start_at: at(2, '13:00'),
    end_at: at(2, '15:00'),
    location: '台大總圖閱覽室',
    note: '',
    partner_id: null,
  })
  addEntry(db, {
    user_id: U.pinyu,
    title: '會計習題練習',
    kind: 'study',
    start_at: at(4, '09:00'),
    end_at: at(4, '11:00'),
    location: '政大商學院 研究室',
    note: '',
    partner_id: null,
  })
  addEntry(db, {
    user_id: U.kevin,
    title: '系學會會議',
    kind: 'other',
    start_at: at(5, '18:00'),
    end_at: at(5, '19:00'),
    location: '學生活動中心 301',
    note: '',
    partner_id: null,
  })
  addEntry(db, {
    user_id: U.youchen,
    title: '經濟學期中複習',
    kind: 'study',
    start_at: at(1, '19:00'),
    end_at: at(1, '21:00'),
    location: '台大經研大樓',
    note: '',
    partner_id: null,
  })

  // 交流紀錄（§13.2）：X1–X3 照名冊；其他使用者的紀錄用固定配對（不依賴 db.connections）。
  const exchange = (
    user_id: number,
    partner_id: number | null,
    event_id: number | null,
    title: string,
    happened_at: string,
    note: string,
  ): void => {
    db.exchange_records.push({
      id: nextId('exchange_records', db),
      user_id,
      partner_id,
      event_id,
      title,
      happened_at,
      note,
      created_at: happened_at,
    })
  }
  exchange(U.demo, U.yuki, null, '日文口說互換', at(-6, '19:30'), 'Yuki 教我幾個日文敬語，我幫她檢查簡報結構。')
  exchange(
    U.demo,
    U.azhe,
    E.pyBasics,
    '共學後交換讀書筆記',
    at(-7, '21:30'),
    'Python 共學結束後，和阿哲交換經濟學與程式的讀書筆記。',
  )
  exchange(U.mia, U.demo, null, '英文簡報互相練習', at(-3, '20:00'), 'Mia 幫我檢查英文簡報的發音與節奏。')

  // 其他使用者：配對取自 people.ts 的 OTHER_CONNECTIONS（已連結）。
  // 最後一欄是「兩人建立日與連結建立日中較晚者」的日偏移；紀錄定在隔天 15:00，確保晚於兩者。
  const OTHER_PAIRS: Array<[number, number, string, number]> = [
    [U.boyu, U.jiahao, '讀書會互助', -25],
    [U.pinyu, U.junjie, '期中考題交流', -2],
    [U.youchen, U.yongqing, '一起寫作業', -8],
    [U.guanting, U.chengen, '咖啡店討論專題', -12],
    [U.ziqing, U.zhihan, '統計作業對題', -17],
  ]
  OTHER_PAIRS.forEach(([a, b, title, laterDay]) => {
    exchange(a, b, null, title, at(laterDay + 1, '15:00'), '')
  })
}
