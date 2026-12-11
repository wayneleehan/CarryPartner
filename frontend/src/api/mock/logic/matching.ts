// 媒合計分與推薦原因（spec §10）。純函式：不碰 db，輸入由 handler／serializer 組好。
import type { CollabMode, MatchInfo, TagCategory, TimeSlot } from '@/api/types'
import { TIME_SLOT_LABELS } from '@/constants'

export interface MatchProfile {
  user_id: number
  // category -> { tag_id: tag_name }，kind=have／want
  have: Partial<Record<TagCategory, Record<number, string>>>
  want: Partial<Record<TagCategory, Record<number, string>>>
  modes: CollabMode[]
  slots: TimeSlot[]
}

// §10.1 類別群組
const LEARNABLE: TagCategory[] = ['skill', 'language', 'sport', 'interest']
const SHARED: TagCategory[] = ['interest', 'sport', 'language']

// §10.2 上限（計入項數）
const CAP_A = 3
const CAP_A2 = 3
const CAP_B1 = 3
const CAP_B2 = 3
const CAP_C1 = 4
const CAP_C2 = 3
const CAP_D1 = 3

// §10.4 不足時補位的固定推薦
const FALLBACK_REASON = '新加入的同學，打聲招呼吧'

// 每次回傳新物件，呼叫端改動不會影響之後的補位
export function makeFallbackMatch(): MatchInfo {
  return { score: 0, two_way: false, reasons: [FALLBACK_REASON] }
}

// 深層凍結的常數版本（唯讀參考）；需要可變物件請用 makeFallbackMatch()
export const FALLBACK_MATCH: Readonly<Omit<MatchInfo, 'reasons'>> & { readonly reasons: readonly string[] } =
  Object.freeze({
    score: 0,
    two_way: false,
    reasons: Object.freeze([FALLBACK_REASON]),
  })

// 時段的固定順序（flexible 不列入「第一個共同時段」）
const TIME_SLOT_ORDER: TimeSlot[] = ['weekday_day', 'weekday_night', 'weekend_day', 'weekend_night']

interface Hit {
  id: number
  name: string
}

type TagSide = Partial<Record<TagCategory, Record<number, string>>>

// 依類別做交集（同類別內比對）；名稱取自 `a`（我方或左側）
function intersect(a: TagSide, b: TagSide, cats: TagCategory[]): Hit[] {
  const hits: Hit[] = []
  for (const cat of cats) {
    const aTags = a[cat] ?? {}
    const bTags = b[cat] ?? {}
    for (const [key, name] of Object.entries(aTags)) {
      const id = Number(key)
      if (Object.prototype.hasOwnProperty.call(bTags, id)) hits.push({ id, name })
    }
  }
  return hits
}

// 依 tag_id 遞增排序後取前 limit 項（「取前 N」依 tag_id 遞增）
function takeFirst(hits: Hit[], limit: number): Hit[] {
  return [...hits].sort((x, y) => x.id - y.id).slice(0, limit)
}

// 兩組命中合併去重，依 tag_id 遞增
function unionHits(...lists: Hit[][]): Hit[] {
  const seen = new Map<number, Hit>()
  for (const list of lists) for (const h of list) if (!seen.has(h.id)) seen.set(h.id, h)
  return [...seen.values()].sort((x, y) => x.id - y.id)
}

// §10.3 名稱串接：取前 2 個名稱，「」包覆，以「、」連接
function quoteNames(hits: Hit[]): string {
  return hits
    .slice(0, 2)
    .map((h) => `「${h.name}」`)
    .join('、')
}

// D2 的時段字串：第一個共同時段；只因 flexible 成立時為「時間彈性」
function slotPhrase(me: MatchProfile, other: MatchProfile): string {
  const common = TIME_SLOT_ORDER.find((s) => me.slots.includes(s) && other.slots.includes(s))
  return common ? TIME_SLOT_LABELS[common] : TIME_SLOT_LABELS.flexible
}

export function scorePair(me: MatchProfile, other: MatchProfile): MatchInfo {
  // A：課程（A1 我想了解、對方修過；A2 對方想了解、我修過）
  const A1 = takeFirst(intersect(me.want, other.have, ['course']), CAP_A)
  const A2 = takeFirst(intersect(other.want, me.have, ['course']), CAP_A2)
  // B：技能（B1 我想學、對方擅長；B2 對方想學、我擅長）
  const B1 = takeFirst(intersect(me.want, other.have, LEARNABLE), CAP_B1)
  const B2 = takeFirst(intersect(other.want, me.have, LEARNABLE), CAP_B2)
  // C：C1 共同興趣、C2 一起學
  const C1 = takeFirst(intersect(me.have, other.have, SHARED), CAP_C1)
  const C2 = takeFirst(intersect(me.want, other.want, [...LEARNABLE, 'course']), CAP_C2)
  // D：D1 交流目標相同（need 只在 want）
  const D1 = takeFirst(intersect(me.want, other.want, ['need']), CAP_D1)

  // D2 時段相符：雙方都有設定，且有共同時段或任一方含 flexible
  const commonSlots = me.slots.filter((s) => other.slots.includes(s))
  const flexibleHolds = me.slots.includes('flexible') || other.slots.includes('flexible')
  const D2 =
    me.slots.length > 0 &&
    other.slots.length > 0 &&
    (commonSlots.length > 0 || flexibleHolds)

  // D3 交流方式相符（只計 online／offline）
  const commonModes = me.modes.filter((m) => other.modes.includes(m))
  const onlineOk = commonModes.includes('online')
  const offlineOk = commonModes.includes('offline')
  const D3 = onlineOk || offlineOk

  const twoWay = (A1.length > 0 || B1.length > 0) && (A2.length > 0 || B2.length > 0)

  let total = 3 * A1.length + 2 * A2.length + 3 * B1.length + 2 * B2.length
  total += 1.5 * C1.length + 1 * C2.length + 1 * D1.length
  if (D2) total += 1
  if (D3) total += 0.5
  if (twoWay) total += 5
  const score = Math.round(total * 10) / 10

  // §10.3 推薦原因，依序產生，最多取 3 條
  const reasons: string[] = []
  if (twoWay) {
    const teach = unionHits(A2, B2)
    const learn = unionHits(A1, B1)
    reasons.push(`雙向互補：你能教對方${quoteNames(teach)}，對方能教你${quoteNames(learn)}`)
  } else {
    if (A1.length > 0) reasons.push(`你想了解${quoteNames(A1)}，對方已修過`)
    if (B1.length > 0) {
      reasons.push(
        B1.length === 1
          ? `你想學${quoteNames(B1)}，而對方擅長${quoteNames(B1)}`
          : `你想學${quoteNames(B1)}，而對方都擅長`,
      )
    }
    if (A2.length > 0) reasons.push(`對方想了解你修過的${quoteNames(A2)}`)
    if (B2.length > 0) reasons.push(`對方想學${quoteNames(B2)}，正好是你擅長的`)
  }
  if (C1.length > 0) reasons.push(`你們都喜歡${quoteNames(C1)}`)
  if (C2.length > 0) reasons.push(`你們都想學${quoteNames(C2)}，可以一起練習`)
  if (D1.length > 0) reasons.push(`你們都在找${quoteNames(D1)}`)
  if (D2) {
    let slotLine = `可配合時段相符：${slotPhrase(me, other)}`
    // D3 併入第 9 條；同時有線上與實體共同時，線上優先
    if (D3) slotLine += onlineOk ? '・都可線上' : '・都可實體'
    reasons.push(slotLine)
  }

  return { score, two_way: twoWay, reasons: reasons.slice(0, 3) }
}

export interface Ranked {
  user_id: number
  match: MatchInfo
}

// §10.4 排序：two_way 優先 → score 遞減 → user_id 遞減（較新的人優先）
export function compareRecommendations(a: Ranked, b: Ranked): number {
  if (a.match.two_way !== b.match.two_way) return a.match.two_way ? -1 : 1
  if (a.match.score !== b.match.score) return b.match.score - a.match.score
  return b.user_id - a.user_id
}
