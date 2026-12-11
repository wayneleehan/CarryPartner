// Demo 名冊固定 ID（spec §13.4）。mock seed 與後端 seed 都照這裡；ID 固定讓 `mock:<id>` token 在重新 seed 後仍有效。
export const U = {
  demo: 1,
  yuki: 2,
  boyu: 3,
  pinyu: 4,
  ziqing: 5,
  azhe: 6,
  mia: 7,
  xiaoyun: 8,
  kevin: 9,
  xiaoyu: 10,
  guanting: 11,
  siyu: 12,
  youchen: 13,
  yating: 14,
  jiahao: 15,
  chengen: 16,
  yongqing: 17,
  yanting: 18,
  zhihan: 19,
  junjie: 20,
  xinyu: 21,
  lisa: 22,
  yuxiang: 23,
  xiaohan: 24,
  haoyu: 25,
} as const

// 社群（spec §13.4）
export const C = {
  python: 1,
  photo: 2,
  accounting: 3,
  japanese: 4,
  badminton: 5,
  project: 6,
} as const

// 活動（spec §13.4）
export const E = {
  pyWorkshop: 1,
  jpCafe: 2,
  badmintonDoubles: 3,
  photoWalk: 4,
  projectBrainstorm: 5,
  econReview: 6,
  pyBasics: 7,
  photoBasics: 8,
  kanaCrash: 9,
  badmintonFriendly: 10,
} as const

// 所有 demo 帳號的密碼（mock 明碼，spec §12.9.4、§13.4）
export const DEMO_PASSWORD = 'demo1234'
// 預設登入的 demo 使用者（小咖哩）
export const DEMO_USER_ID = U.demo
