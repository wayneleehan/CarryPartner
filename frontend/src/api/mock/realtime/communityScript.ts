// 社群聊天的腳本化回覆與環境事件（spec §8.4、§12.9.5）。
// 只寫 db、persist、publish；不碰 handler 的權限規則。
import { C } from '../ids'
import { nowStr } from '../clock'
import { onConnect, publish } from '../bus'
import { getDb, nextId, persist } from '../db'
import type { MockDb } from '../schema'
import { communityMessage } from '../serializers/content'

const REPLY_LINES = [
  '我也是剛開始學，今天在練 list comprehension。',
  '有人週末想一起寫作業嗎？',
  '剛看到一個很適合入門的資源，等等貼到聊天室。',
  '我的環境還在裝，能不能先分享一下步驟？',
  '好耶，下次聚會我帶筆電來。',
]

const AMBIENT_LINES = [
  '有人在學 pandas 嗎？我卡在 groupby 很久。',
  '今天的爬蟲練習終於跑通了，超有成就感！',
  '請問 Python 3.12 安裝完要改哪個環境變數？',
]

const AMBIENT_DELAY_MS = 25_000

/** 目前仍是某社群成員、且帳號啟用中的使用者 id（依加入時間舊→新）。 */
function activeMemberIds(db: MockDb, communityId: number): number[] {
  return db.community_members
    .filter((m) => m.community_id === communityId)
    .filter((m) => db.users.some((u) => u.id === m.user_id && u.is_active))
    .sort((a, b) => (a.joined_at !== b.joined_at ? (a.joined_at < b.joined_at ? -1 : 1) : a.id - b.id))
    .map((m) => m.user_id)
}

/** 依索引輪流取值（確定性，不用亂數）。 */
function rotate<T>(items: readonly T[], index: number): T {
  return items[index % items.length]
}

/** 該社群目前的訊息總數；作為輪流取句、取人的索引。 */
function communityMessageCount(db: MockDb, communityId: number): number {
  return db.community_messages.filter((m) => m.community_id === communityId).length
}

/** 以指定成員的名義寫入一則聊天訊息，寫回 db 後推播給該社群所有成員。 */
function postAsMember(db: MockDb, communityId: number, senderId: number, body: string): void {
  const row = {
    id: nextId('community_messages', db),
    community_id: communityId,
    sender_id: senderId,
    body,
    created_at: nowStr(),
  }
  db.community_messages.push(row)
  persist()
  publish(activeMemberIds(db, communityId), {
    type: 'community.message',
    data: { message: communityMessage(db, row) },
  })
}

/** 我在社群聊天發言後 2–4 秒，該社群另一位成員回一則（發言者與句子依訊息數輪流取用）。 */
export function scheduleCommunityReply(communityId: number, meId: number): void {
  const delay = 2000 + Math.random() * 2000
  setTimeout(() => {
    const db = getDb()
    const candidates = activeMemberIds(db, communityId).filter((id) => id !== meId)
    if (candidates.length === 0) return
    const index = communityMessageCount(db, communityId)
    postAsMember(db, communityId, rotate(candidates, index), rotate(REPLY_LINES, index))
  }, delay)
}

// 每位使用者在一次頁面載入中只會觸發一次環境事件；只有真的發言（成功寫入）才會標記。
const ambientDelivered = new Set<number>()
const ambientPending = new Set<number>()

/**
 * 環境事件：使用者連上後 25 秒，「Python 初學者交流」（社群 1）有另一位成員發言。
 * 只在該使用者是社群成員時發生（否則看不到該社群的即時訊息）；未發生時不標記，之後可再次排程。
 */
export function startAmbientCommunity(userId: number): void {
  if (ambientDelivered.has(userId) || ambientPending.has(userId)) return
  ambientPending.add(userId)
  setTimeout(() => {
    ambientPending.delete(userId)
    const db = getDb()
    const members = activeMemberIds(db, C.python)
    if (!members.includes(userId)) return
    const candidates = members.filter((id) => id !== userId)
    if (candidates.length === 0) return
    const index = communityMessageCount(db, C.python)
    postAsMember(db, C.python, rotate(candidates, index), rotate(AMBIENT_LINES, index))
    ambientDelivered.add(userId)
  }, AMBIENT_DELAY_MS)
}

/** 測試專用：清除「本次頁面載入已觸發」的紀錄。 */
export function resetCommunityScriptForTest(): void {
  ambientDelivered.clear()
  ambientPending.clear()
}

// test 模式不自動註冊環境事件（測試直接呼叫匯出函式＋fake timers）。
if (import.meta.env.MODE !== 'test') {
  onConnect((userId) => startAmbientCommunity(userId))
}
