// F15 論壇 seed：18 篇貼文（spec §13.2、§13.4 貼文表）、標籤、留言與回覆、按讚、demo 收藏。
// 只寫正規化欄位（不寫 comment_count、like_count、is_saved 等衍生欄位）；時間一律相對今天；不用亂數。
import type {
  DateTimeStr,
  PostCategory,
  PostMode,
  RecruitStatus,
  TagCategory,
  TimeSlot,
} from '@/api/types'
import { addMinutes, at, nowStr } from '../clock'
import { ensureTag, nextId } from '../db'
import { U } from '../ids'
import type { MockDb } from '../schema'

const { demo, yuki, boyu, pinyu, ziqing, azhe, mia, xiaoyun, kevin, guanting, siyu, youchen, yating, jiahao, chengen, yongqing, yanting, zhihan, xinyu, lisa, yuxiang } = U

type TagSeed = [TagCategory, string]

interface CommentSeed {
  by: number
  body: string
  /** 距離貼文發佈的分鐘數；超過現在時間時截到現在。 */
  min: number
  /** 回覆對象：同一篇留言列表中、頂層留言的索引（只有一層）。 */
  reply?: number
}

interface PostSeed {
  id: number
  author: number
  category: PostCategory
  subcategory: string
  title: string
  body: string
  need: string
  mode: PostMode
  slots: TimeSlot[]
  headcount?: number
  status?: RecruitStatus
  /** 封面編號，對應 `/demo/cover-NN.jpg`。 */
  cover?: number
  tags: TagSeed[]
  created: () => DateTimeStr
  updated?: () => DateTimeStr
  likes: number[]
  comments: CommentSeed[]
}

const POSTS: PostSeed[] = [
  {
    id: 1,
    author: yuki,
    category: 'language',
    subcategory: '日文口說',
    title: '找日文口說練習夥伴（每週三晚上）',
    body: '嗨，我是日文系大三的 Yuki。目前在準備日檢 N3 的口說部分，想找一位同樣想練口說的夥伴。每週三晚上用視訊聊 40 分鐘左右，前半段用日文聊日常話題，後半段互相糾正發音與語法。不限程度，初級和中級都歡迎，我會先準備幾個題目。如果你也在學日文，歡迎私訊我，我們可以先試一次看看合不合拍。',
    need: '語言交換',
    mode: 'online',
    slots: ['weekday_night'],
    cover: 1,
    tags: [
      ['language', '日文'],
      ['interest', '咖啡'],
    ],
    created: () => at(-16, '20:30'),
    likes: [demo, boyu, azhe, mia, xiaoyun, guanting, youchen, yating, chengen],
    comments: [
      { by: yating, body: '我也在準備日檢 N2，有興趣的話可以一起練！', min: 90 },
      { by: yuki, body: '太好了！那我們先約週三晚上試聊一次。', min: 150, reply: 0 },
      { by: demo, body: '我英文比較好，日文只會基礎，可以一起練嗎？', min: 300 },
      { by: yuki, body: '當然可以，歡迎一起！', min: 320, reply: 2 },
      { by: mia, body: '請問是線上還是實體？我住台北市內。', min: 600 },
      { by: yuki, body: '以線上視訊為主，之後想見面再約咖啡廳。', min: 640, reply: 4 },
    ],
  },
  {
    id: 2,
    author: pinyu,
    category: 'recruit',
    subcategory: '找讀書夥伴',
    title: '初會期中考衝刺，徵 2 位讀書夥伴',
    body: '初級會計期中考在下週三，我和幾位同學約每週二、四晚上在圖書館討論題目，目前還缺 2 位。我們會先從分錄與應收帳款開始複習，每次做一份習題，最後一起對答案、整理錯題。不會強迫每個人全程參加，只要能配合每週至少兩次的時段就好。有意願的話留言或私訊我，我會把討論群組連結傳給你。',
    need: '找讀書夥伴',
    mode: 'offline',
    slots: ['weekday_night', 'weekend_day'],
    headcount: 2,
    status: 'open',
    tags: [['course', '初級會計']],
    created: () => at(-6, '18:40'),
    likes: [demo, boyu, azhe, kevin, siyu, youchen, chengen, yongqing],
    comments: [
      { by: boyu, body: '我可以參加！平常週二晚上都有空，期中前一起衝一下。', min: 120 },
      { by: pinyu, body: '太好了，那我們下週二先到圖書館試一次。', min: 200, reply: 0 },
      { by: demo, body: '我也想加入，但分錄還不太熟，這樣可以嗎？', min: 400 },
      { by: pinyu, body: '可以啊，正好我們先從分錄複習起。', min: 430, reply: 2 },
    ],
  },
  {
    id: 3,
    author: yanting,
    category: 'recruit',
    subcategory: '找活動夥伴',
    title: '週末羽球缺一咖',
    body: '原本缺一位的週六羽球雙打已經找到人，本場名額已經滿了。之後大約每兩週會再約一次，時段多半是週末上午，在台大體育館打雙打。程度不要求太高，中級以上打得順就好。我們有群組會提前一週公告時間，想加入下一場可以先留言，我會把你記在名單上。',
    need: '活動夥伴',
    mode: 'offline',
    slots: ['weekend_day'],
    headcount: 1,
    status: 'full',
    tags: [['sport', '羽球']],
    created: () => at(-12, '10:15'),
    likes: [youchen, jiahao, guanting, chengen, zhihan, yongqing],
    comments: [
      { by: youchen, body: '我是台大的，下次有缺人可以找我嗎？', min: 60 },
      { by: yanting, body: '好啊，下次開放名額時會通知你。', min: 120, reply: 0 },
    ],
  },
  {
    id: 4,
    author: yuxiang,
    category: 'recruit',
    subcategory: '尋找專案組員',
    title: '專題 App 開發徵 UI 設計組員',
    body: '我們是三人小組，正在做一款幫大學生整理選課與讀書時程的 App。後端與資料庫已經有雛形，前端也在進行中。現在缺 2 位組員：一位負責 UI 設計（Figma 版面、配色與主要流程的原型），一位負責前端切版。希望你有基本的設計或前端經驗，能配合每週一次的線上討論。專題六月前要完成，之後可以放進作品集。有興趣的話留言或私訊我，附上作品連結會更好。',
    need: '專案合作',
    mode: 'any',
    slots: ['weekday_night', 'weekend_day'],
    headcount: 2,
    status: 'open',
    cover: 10,
    tags: [
      ['skill', 'UI/UX 設計'],
      ['skill', 'Figma'],
    ],
    created: () => at(-2, '19:00'),
    likes: [demo, boyu, azhe, kevin, siyu, yating, guanting, zhihan],
    comments: [
      { by: demo, body: '我有用過 Figma，想請問需要交什麼樣的成果？', min: 90 },
      { by: yuxiang, body: '主要是三頁核心流程的高擬真原型，再加一份設計說明。', min: 150, reply: 0 },
      { by: siyu, body: '請問這個專題跟「專題開發夥伴」社群是同一組嗎？', min: 200 },
      { by: yuxiang, body: '是的，之後會在社群裡統一討論與分工。', min: 230, reply: 2 },
    ],
  },
  {
    id: 5,
    author: youchen,
    category: 'course',
    subcategory: '觀念討論',
    title: '經濟學原理第 5 章彈性觀念求解說',
    body: '第 5 章的需求價格彈性和總收益的關係很多人卡住，尤其是單位彈性那一段。我的判斷方法是：先比較價格變動的百分比與數量變動的百分比，哪個比較大，就能判斷是富有彈性、缺乏彈性還是單位彈性。下週我會整理一份短講解，有人想一起對題目的話歡迎留言，你不懂的題目也可以直接貼上來，我們一起拆解。',
    need: '觀念解說',
    mode: 'any',
    slots: ['flexible'],
    tags: [['course', '經濟學原理']],
    created: () => at(-19, '21:15'),
    likes: [demo, azhe, zhihan, mia, yongqing, guanting, siyu],
    comments: [
      { by: mia, body: '總收益那張圖我一直看不懂，謝謝整理！', min: 300 },
      { by: boyu, body: '補充：收入彈性和替代品那段在課本第 170 頁附近。', min: 360 },
    ],
  },
  {
    id: 6,
    author: zhihan,
    category: 'interest',
    subcategory: '攝影交流',
    title: '攝影外拍：華山文創園區',
    body: '我們攝影同好會近期會去華山文創園區外拍，主題是老建築的光影與人像，器材不限，手機也可以。預計下午兩點集合，拍到傍晚就解散。想交流構圖與後製的同學都歡迎來，活動詳情會公告在社群，先看看有沒有人想一起。',
    need: '興趣交流',
    mode: 'offline',
    slots: ['weekend_day'],
    cover: 6,
    tags: [
      ['interest', '攝影'],
      ['skill', '攝影後製'],
    ],
    created: () => at(-9, '12:20'),
    likes: [demo, ziqing, xiaoyun, pinyu, yating, chengen, yongqing],
    comments: [
      { by: xiaoyun, body: '我的相機是入門款，可以跟去嗎？', min: 100 },
      { by: zhihan, body: '當然可以，入門相機最適合練構圖。', min: 150, reply: 0 },
      { by: ziqing, body: '華山的光線下午三點後很漂亮，記得多留一點時間。', min: 300 },
      { by: demo, body: '我有攝影基礎，請問需要先報名嗎？', min: 400 },
      { by: zhihan, body: '需要在活動頁面報名，名額有限。', min: 420, reply: 3 },
    ],
  },
  {
    id: 7,
    author: boyu,
    category: 'course',
    subcategory: '筆記分享',
    title: '資料結構期中筆記（含 Python 範例）',
    body: '整理了資料結構前半學期的重點筆記，包含陣列、鏈結串列、堆疊與佇列，每個章節都附上 Python 實作，方便對照課本的偽代碼看。樹的部分還在補，目前先放前三章。格式是 Markdown 加上程式碼區塊，需要的話可以私訊我，我再傳檔案。如果有錯誤也歡迎指正，一起把筆記弄得更完整。',
    need: '筆記交流',
    mode: 'online',
    slots: ['weekday_night', 'flexible'],
    tags: [
      ['course', '資料結構'],
      ['skill', 'Python'],
    ],
    created: () => at(-14, '16:45'),
    likes: [mia, jiahao, youchen, pinyu, azhe],
    comments: [
      { by: jiahao, body: 'Python 範例有標註時間複雜度嗎？這樣複習比較快。', min: 90 },
      { by: boyu, body: '有的，每個函式底下都寫了 Big-O。', min: 130, reply: 0 },
      { by: azhe, body: '能不能也分享一下堆疊的題目？', min: 400 },
    ],
  },
  {
    id: 8,
    author: ziqing,
    category: 'recruit',
    subcategory: '尋找設計或剪輯夥伴',
    title: '系學會宣傳影片徵剪輯夥伴',
    body: '系學會下學期要做一支約三分鐘的招生宣傳影片，素材和海報我會負責，拍攝也大致完成了。目前缺一位會剪輯的同學一起完成，工作內容包括粗剪、配字幕與基本調色，預計兩週內交出初版。希望你熟悉 Premiere 或 DaVinci，會用 Photoshop 調字幕樣式更好。這是服務性質的合作，會在作品集上註明你的名字。有興趣的話留言或私訊我，我們再約時間看素材。',
    need: '專案合作',
    mode: 'any',
    slots: ['weekday_night'],
    headcount: 1,
    status: 'open',
    cover: 4,
    tags: [
      ['skill', '影片剪輯'],
      ['skill', 'Photoshop'],
    ],
    created: () => at(-4, '19:50'),
    likes: [demo, boyu, kevin, youchen, chengen, zhihan],
    comments: [
      { by: demo, body: '我想學影片剪輯，也可以參與嗎？', min: 60 },
      { by: ziqing, body: '可以先聊聊你的經驗，我們再決定分工。', min: 90, reply: 0 },
      { by: kevin, body: '我的 Photoshop 還可以，字幕樣式可以先幫忙做一版。', min: 200 },
    ],
  },
  {
    id: 9,
    author: mia,
    category: 'language',
    subcategory: '英文練習',
    title: '英文簡報互相練習，每週一次',
    body: '想找人一起練英文簡報和即席問答，每週線上約一次，每人輪流準備五分鐘的主題，另一人負責提問與回饋。內容可以是課堂報告、履歷面試或自己喜歡的題目，重點是講清楚、不要照稿唸。目前有兩到三位同學固定參加，程度大約是中高級。想加入的話先說一下你的目標，我們再排時間。',
    need: '語言交換',
    mode: 'online',
    slots: ['weekday_night'],
    tags: [['language', '英文']],
    created: () => at(-11, '20:05'),
    likes: [yuki, azhe, xiaoyun, kevin, yating],
    comments: [
      { by: chengen, body: '我英文簡報常常超時，可以加入嗎？', min: 120 },
      { by: mia, body: '可以，第一次先用計時器練習看看。', min: 150, reply: 0 },
    ],
  },
  {
    id: 10,
    author: jiahao,
    category: 'course',
    subcategory: '資源交流',
    title: 'Python 自學資源整理（免費）',
    body: '整理了一份適合初學者的 Python 免費資源清單，依照「語法入門、實作練習、小專案」三個階段排列。包含官方教學、幾本免費線上書籍，以及一些互動式練習網站，每項都標註適合的程度與大約需要的時間。我不推廣付費課程，清單每學期會更新一次。如果你有推薦的好資源，也歡迎留言補充，我再加進去。',
    need: '技能學習',
    mode: 'online',
    slots: ['flexible'],
    cover: 5,
    tags: [
      ['skill', 'Python'],
      ['course', '程式設計'],
    ],
    created: () => at(-17, '15:10'),
    likes: [demo, boyu, mia, youchen, pinyu, chengen, zhihan, guanting],
    comments: [
      { by: demo, body: '很需要！能補充一個適合完全零基礎的網站嗎？', min: 120 },
      { by: jiahao, body: '可以，我下次補上互動式的入門練習平台。', min: 200, reply: 0 },
      { by: boyu, body: '我之前整理過一些 Python 小練習，有需要再傳給你。', min: 260 },
      { by: youchen, body: '感謝分享，已經收藏了！', min: 300 },
      { by: chengen, body: '請問有沒有不需要英文的版本？', min: 360 },
    ],
  },
  {
    id: 11,
    author: demo,
    category: 'course',
    subcategory: '考試準備',
    title: '統計學小考題型討論',
    body: '下週統計學有一次小考，老師說會出信賴區間與假設檢定的計算題，還有一題選擇題考觀念。我整理了上課範例，覺得最容易出錯的是單尾與雙尾的判斷，以及 p 值的解讀。想問大家有沒有遇過類似題型，或有沒有好用的練習題來源，我們一起整理成一份共用題庫。',
    need: '考試準備',
    mode: 'any',
    slots: ['weekday_night'],
    tags: [['course', '統計學']],
    created: () => at(-2, '20:10'),
    updated: () => at(-1, '09:20'),
    likes: [yuki, azhe, kevin, yating, guanting],
    comments: [
      { by: guanting, body: '我們班小考也是這幾題，我可以把去年的考古題整理給你們。', min: 90 },
      { by: demo, body: '太好了！那我們可以整理成共用的表格。', min: 120, reply: 0 },
      { by: chengen, body: '單尾和雙尾我一直搞混，有沒有推薦的講解？', min: 300 },
      { by: azhe, body: '我可以把上課錄音的重點傳給你，應該會有幫助。', min: 360 },
    ],
  },
  {
    id: 12,
    author: kevin,
    category: 'course',
    subcategory: '課程問題',
    title: '財務管理 CAPM 計算題卡住了',
    body: '作業第三題要用 CAPM 算股東要求報酬率，題目給的是無風險利率、市場報酬和 beta，但我算出來的數字和解答差很多。我懷疑是市場風險溢酬的算法搞錯，或是百分比和小數混在一起。如果有人會這題，可以幫我看一下算式嗎？我可以先把草稿拍照傳過來。',
    need: '觀念解說',
    mode: 'any',
    slots: ['weekday_night', 'flexible'],
    tags: [
      ['course', '財務管理'],
      ['skill', 'Excel'],
    ],
    created: () => at(-7, '22:30'),
    likes: [boyu, mia, youchen, chengen],
    comments: [
      { by: youchen, body: '你是不是把 beta 乘錯了？beta 應該乘在市場風險溢酬 (Rm − Rf) 上。', min: 120 },
      { by: kevin, body: '對，我把 beta 乘在 Rm 上面了，謝謝！', min: 150, reply: 0 },
      { by: ziqing, body: '我上學期也卡過，記得把單位統一成小數。', min: 300 },
    ],
  },
  {
    id: 13,
    author: yating,
    category: 'language',
    subcategory: '日文口說',
    title: '日檢 N2 讀書計畫分享',
    body: '今年六月要考日檢 N2，從三月開始排了一套讀書計畫：平日每天背 30 個單字，晚上做一回讀解，週末練聽解和模擬題。我把每週進度與常用的文法書、題庫整理成一份表格，有需要的人可以參考。最重要的是每週檢討錯題，我會寫在筆記本上，不然很快就忘了。有人想一起準備的話，可以互相考試。',
    need: '筆記交流',
    mode: 'online',
    slots: ['weekday_night', 'weekend_day'],
    cover: 2,
    tags: [['language', '日文']],
    created: () => at(-3, '21:40'),
    likes: [demo, yuki, azhe, xiaoyun, chengen, jiahao],
    comments: [
      { by: yuki, body: '文法書是哪一本？我也在準備 N3，可以參考嗎？', min: 90 },
      { by: yating, body: '我用的是 N2 文法那本，我可以拍照片給你看目錄。', min: 150, reply: 0 },
      { by: demo, body: '謝謝分享！想請問單字怎麼背比較有效？', min: 240 },
    ],
  },
  {
    id: 14,
    author: yongqing,
    category: 'interest',
    subcategory: '其他興趣',
    title: '桌遊夜揪團心得',
    body: '上週六在西門的桌遊店玩了一整晚，玩了狼人殺、卡坦和一款合作型的解謎遊戲。最有趣的是解謎那款，大家要靠溝通才能通關，願意聽別人的想法比誰聰明更重要。下次想再約一次，主要玩策略類，新手也可以來。平常喜歡桌遊的同學，歡迎留言或私訊，我們在群組裡約時間。',
    need: '興趣交流',
    mode: 'offline',
    slots: ['weekend_night'],
    tags: [['interest', '桌遊']],
    created: () => at(-10, '22:10'),
    likes: [yating, kevin, guanting, youchen, zhihan],
    comments: [
      { by: kevin, body: '合作型遊戲我也很喜歡，下次有空算我一個。', min: 120 },
      { by: yongqing, body: '好啊，我把你加進群組。', min: 150, reply: 0 },
      { by: chengen, body: '請問卡坦適合幾個人一起玩？', min: 200 },
      { by: yongqing, body: '三到四人最好玩，五人以上會比較久。', min: 230, reply: 2 },
    ],
  },
  {
    id: 15,
    author: guanting,
    category: 'recruit',
    subcategory: '尋找專案組員',
    title: '黑客松組隊：還差一位後端',
    body: '這次的校園黑客松，我們組已經有前端和設計，只差一位後端工程師。我們打算用 Python 搭建 API 並串接資料庫，目標是在十二小時內完成可以展示的 demo。目前名額已經補齊，這篇先標記為已結束。之後如果有類似活動，會再開新的招募，也謝謝大家的關注。',
    need: '專案合作',
    mode: 'any',
    slots: ['weekend_day', 'weekend_night'],
    headcount: 1,
    status: 'closed',
    tags: [
      ['skill', 'Python'],
      ['skill', '網頁開發'],
    ],
    created: () => at(-13, '14:00'),
    likes: [boyu, mia, yating, jiahao, zhihan, pinyu],
    comments: [
      { by: chengen, body: '恭喜組隊成功！之後有活動也記得分享。', min: 120 },
      { by: guanting, body: '一定！謝謝。', min: 150, reply: 0 },
    ],
  },
  {
    id: 16,
    author: xinyu,
    category: 'language',
    subcategory: '韓文交流',
    title: '韓文初學者互相打氣',
    body: '剛開始學韓文三個月，發現最難的是發音和收音，常常看得懂字，唸出來卻完全不一樣。想找幾位同樣是初學的同學，每週晚上用線上通話互相唸課本、聽歌、練對話，順便打氣。不一定要很會，重點是願意開口。有興趣的留言，我們先建一個小群組。',
    need: '語言交換',
    mode: 'online',
    slots: ['weekday_night'],
    tags: [
      ['language', '韓文'],
      ['interest', '音樂'],
    ],
    created: () => at(-1, '21:10'),
    likes: [demo, azhe, yating, chengen, zhihan],
    comments: [
      { by: demo, body: '我也是初學，要不要一起？', min: 60 },
      { by: xinyu, body: '沒問題，我晚點把群組連結傳給你。', min: 90, reply: 0 },
      { by: yating, body: '收音可以先分辨 ㄱ、ㄴ、ㄹ、ㅁ 的差別，會比較有幫助。', min: 150 },
    ],
  },
  {
    id: 17,
    author: chengen,
    category: 'interest',
    subcategory: '運動交流',
    title: '晨跑夥伴：政大河堤',
    body: '每週三、五早上六點半在政大河堤慢跑，配速不快，大約五到六公里，跑完會一起去附近吃早餐。目前大概三四個人固定來，想找能早起、想養成運動習慣的同學一起。不用報名，直接到現場就可以，下雨天就取消，會在群組通知。',
    need: '活動夥伴',
    mode: 'offline',
    slots: ['weekday_day', 'weekend_day'],
    tags: [['sport', '慢跑']],
    created: () => at(-3, '21:30'),
    likes: [boyu, youchen, yanting, zhihan],
    comments: [
      { by: youchen, body: '我也住附近，下次可以加入嗎？', min: 60 },
      { by: chengen, body: '歡迎！明天早上六點半河堤見。', min: 90, reply: 0 },
    ],
  },
  {
    id: 18,
    author: lisa,
    category: 'recruit',
    subcategory: '找讀書夥伴',
    title: '多益 800 衝刺讀書會',
    body: '想在暑假前考到多益 800，目前約 700 分上下，聽力還可以，閱讀常常時間不夠。打算組一個三到四人的線上讀書會，每週固定兩次，每次做一回模擬題，然後逐題檢討。我會負責整理時間表與題庫，大家照自己的進度來，不用一樣快。有興趣的同學歡迎留言。',
    need: '找讀書夥伴',
    mode: 'online',
    slots: ['weekday_night', 'weekend_day'],
    headcount: 3,
    status: 'open',
    tags: [['language', '英文']],
    created: () => addMinutes(nowStr(), -50),
    likes: [demo, mia, kevin, siyu],
    comments: [
      { by: mia, body: '閱讀也是我的弱項，我想加入！', min: 10 },
      { by: lisa, body: '好呀，先說說你的目標分數吧。', min: 20, reply: 0 },
    ],
  },
]

/** 不晚於現在的時間（貼文與留言都是過去發生的事）。 */
function notFuture(dt: DateTimeStr): DateTimeStr {
  const now = nowStr()
  return dt > now ? now : dt
}

/** 論壇 seed：18 篇貼文、標籤、留言與回覆、按讚，以及 demo 的收藏。 */
export function seedPosts(db: MockDb): void {
  const createdById = new Map<number, DateTimeStr>()

  for (const p of POSTS) {
    const created = p.created()
    createdById.set(p.id, created)
    db.posts.push({
      id: p.id,
      author_id: p.author,
      category: p.category,
      subcategory: p.subcategory,
      title: p.title,
      body: p.body,
      need_type: p.need,
      mode: p.mode,
      time_slots: [...p.slots],
      headcount: p.headcount ?? null,
      image_url: p.cover === undefined ? null : `/demo/cover-${String(p.cover).padStart(2, '0')}.jpg`,
      recruit_status: p.status ?? null,
      created_at: created,
      updated_at: p.updated ? p.updated() : created,
    })

    for (const [category, name] of p.tags) {
      const tag = ensureTag(db, category, name)
      db.post_tags.push({ post_id: p.id, tag_id: tag.id })
    }

    p.likes.forEach((userId, i) => {
      db.post_likes.push({
        post_id: p.id,
        user_id: userId,
        created_at: notFuture(addMinutes(created, 30 + i * 40)),
      })
    })

    // 留言 id 依序取得；回覆指向同一篇中的頂層留言（只有一層）
    const commentIds: number[] = []
    for (const c of p.comments) {
      const id = nextId('post_comments', db)
      commentIds.push(id)
      db.post_comments.push({
        id,
        post_id: p.id,
        author_id: c.by,
        parent_id: c.reply === undefined ? null : commentIds[c.reply],
        body: c.body,
        created_at: notFuture(addMinutes(created, c.min)),
      })
    }
  }

  // demo 收藏 P1、P4、P7
  for (const postId of [1, 4, 7]) {
    const created = createdById.get(postId) ?? nowStr()
    db.saved_posts.push({
      user_id: demo,
      post_id: postId,
      created_at: notFuture(addMinutes(created, 300)),
    })
  }
}
