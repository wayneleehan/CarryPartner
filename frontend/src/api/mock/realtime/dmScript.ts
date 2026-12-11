// 私訊的腳本化回覆與環境私訊（spec §12.9.5）。
// 只寫 db、persist、publish；不呼叫 REST handler，避免循環依賴。
import type { Message } from '@/api/types'
import { onConnect, publish } from '../bus'
import { nowStr } from '../clock'
import { getDb, nextId, persist } from '../db'
import { U } from '../ids'
import { isBlockedEitherWay, isConnected } from '../serializers/base'
import { message, unreadTotal } from '../serializers/people'
import type { MessageRow, MockDb } from '../schema'

const REPLY_DELAY_MIN_MS = 1500
const REPLY_DELAY_SPAN_MS = 1500
const AMBIENT_DELAY_MS = 12_000
const AMBIENT_SENDER_ID = U.mia
const AMBIENT_TEXT = '嗨！我把期中考的重點整理成一份筆記了，有需要的話我可以傳給你。'

// 每位角色的專屬回覆池（4–6 句），依「對方已傳幾則」輪流取用，結果可重現。
const REPLY_POOLS: Partial<Record<number, readonly string[]>> = {
  [U.yuki]: [
    '好啊！那我們週四晚上視訊練日文？',
    '我今天把上次的日文口說題目整理好了，等等傳給你～',
    '你的簡報架構我看過了，第二頁可以再精簡一點，很有說服力喔！',
    '週三晚上我有空，要不要先約一次 30 分鐘的小練習？',
    '今天的日文句型你記住幾個了？我先考你「〜ておく」的用法。',
    '謝謝你願意陪我練，我也會把你的簡報再看一遍！',
  ],
  [U.azhe]: [
    '收到，明天下午的讀書會我會準時到。',
    '我把經濟學原理第五章的筆記整理成表格了，等等傳你。',
    '那題彈性的計算我又算了一次，答案跟你一樣，應該沒問題。',
    '週末要不要一起去圖書館？我可以多帶一台筆電。',
    '好，那我們就照你的進度表走，有問題隨時丟訊息給我。',
  ],
  [U.mia]: [
    '哈哈對啊！我等等把照片丟到群組裡，你挑幾張喜歡的。',
    '攝影外拍的集合時間我再確認一下，應該是週六早上九點。',
    '你說的那個構圖我試過了，光線很好，下次一起去拍。',
    '我下週有一個簡報要交，到時候可能需要你幫我看一下。',
    '好的好的，我先去忙，晚點再聊！',
  ],
  [U.xiaoyun]: [
    '沒問題，我把那份講義的重點整理給你，應該下午就能傳。',
    '你問的那個活動我幫你查過了，報名時間是週五晚上前。',
    '如果還需要別的資料，跟我說一聲就好，我都可以幫忙找。',
    '我今天比較忙，明天中午前回你可以嗎？',
  ],
}

// 其他人使用的通用回覆池。
const GENERIC_REPLIES: readonly string[] = [
  '好的，謝謝你的訊息！',
  '收到囉，我晚點再仔細看一下。',
  '哈哈，這個我也有同感。',
  '要不要找時間聊聊？我最近比較有空。',
  '沒問題，之後有需要再跟我說。',
  '了解！我整理好會再跟你說。',
]

/** 某位使用者的腳本回覆池；沒有專屬池的人用通用池。 */
export function replyPoolFor(userId: number): readonly string[] {
  return REPLY_POOLS[userId] ?? GENERIC_REPLIES
}

/** 只在雙方已連結且未互相封鎖時才由腳本代為發言。 */
function canScript(db: MockDb, fromId: number, toId: number): boolean {
  return fromId !== toId && isConnected(db, fromId, toId) && !isBlockedEitherWay(db, fromId, toId)
}

/** 寫入一則訊息、persist，並推播給雙方（dm.new）與收件者（unread.update）。不符合條件時不寫入。 */
function deliver(fromId: number, toId: number, body: string): Message | null {
  const db = getDb()
  if (!canScript(db, fromId, toId)) return null
  const row: MessageRow = {
    id: nextId('messages', db),
    sender_id: fromId,
    receiver_id: toId,
    body,
    created_at: nowStr(),
    read_at: null,
  }
  db.messages.push(row)
  persist()
  const msg = message(row)
  publish([fromId, toId], { type: 'dm.new', data: { message: msg } })
  publish([toId], { type: 'unread.update', data: { total: unreadTotal(db, toId) } })
  return msg
}

/**
 * fromId 在 1.5–3 秒後回 toId 一則（由 fromId 的回覆池取句）。
 * 排程時與送出時都檢查「已連結且未封鎖」，所以不會回給陌生人或已封鎖的人。
 */
export function scheduleReply(fromId: number, toId: number): void {
  if (!canScript(getDb(), fromId, toId)) return
  const delay = REPLY_DELAY_MIN_MS + Math.random() * REPLY_DELAY_SPAN_MS
  setTimeout(() => {
    const db = getDb()
    const pool = replyPoolFor(fromId)
    // 依 fromId 已傳給 toId 的則數輪流取句（確定性，不用亂數）
    const sent = db.messages.filter((m) => m.sender_id === fromId && m.receiver_id === toId).length
    deliver(fromId, toId, pool[sent % pool.length])
  }, delay)
}

// 每位使用者在一次頁面載入中只會收到一則環境私訊；只有真的送出（deliver 成功）才會標記。
const ambientDelivered = new Set<number>()
const ambientPending = new Set<number>()

/**
 * 每位使用者每次頁面載入最多一則：12 秒後 Mia 傳一則私訊給 userId（已連結且未封鎖時才送）。
 * 若送出時條件不符（例如尚未與 Mia 連結），不標記，之後再次連線時會重新排程。
 */
export function startAmbientDm(userId: number): void {
  if (ambientDelivered.has(userId) || ambientPending.has(userId)) return
  ambientPending.add(userId)
  setTimeout(() => {
    ambientPending.delete(userId)
    if (deliver(AMBIENT_SENDER_ID, userId, AMBIENT_TEXT)) ambientDelivered.add(userId)
  }, AMBIENT_DELAY_MS)
}

/** 測試專用：清除「本次頁面載入已觸發」的紀錄。 */
export function resetDmScriptForTest(): void {
  ambientDelivered.clear()
  ambientPending.clear()
}

// test 模式不自動註冊環境事件（測試直接呼叫匯出函式＋fake timers）。
if (import.meta.env.MODE !== 'test') {
  onConnect((userId) => startAmbientDm(userId))
}
