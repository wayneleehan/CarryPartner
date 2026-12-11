// Realtime e2e（backend plan T12 Step 3）：兩個獨立 supabase client（demo＝A、yuki＝B）各自建立 SupabaseSocket，
// 對真實的本機 Realtime（private broadcast＋realtime.messages RLS）驗證推播與隔離。需要 `supabase start`；
// 資料庫由 vitest.supabase.setup.ts 先 `supabase db reset`。
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { setSupabaseForTests } from './client'
import { communityContentSupabase } from './communityContent'
import { messagesSupabase } from './messages'
import { SupabaseSocket } from './socket'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string

interface Frame { type: string; data: Record<string, unknown> }
interface Peer { name: string; client: SupabaseClient; socket: SupabaseSocket; frames: Frame[]; me: number }

function newClient(): SupabaseClient {
  // 每個 client 各自的 storage，避免兩個使用者共用 session
  const mem = new Map<string, string>()
  return createClient(URL_, KEY, {
    auth: {
      persistSession: false, autoRefreshToken: false, detectSessionInUrl: false,
      storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) },
    },
  })
}

async function connect(name: string, username: string): Promise<Peer> {
  const client = newClient()
  const { error } = await client.auth.signInWithPassword({ email: `${username}@example.test`, password: 'demo1234' })
  if (error) throw new Error(`seed 登入失敗 ${username}：${error.message}`)
  setSupabaseForTests(client) // SupabaseSocket 與 adapter 都透過 getSupabase() 取得「目前」的 client
  const frames: Frame[] = []
  const socket = new SupabaseSocket('ws://unused')
  const hello = new Promise<number>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${name} 的 socket 5 秒內沒有 OPEN`)), 5000)
    socket.onmessage = (ev) => {
      const f = JSON.parse(ev.data) as Frame
      if (f.type === 'hello') { clearTimeout(t); resolve(f.data.user_id as number) } else frames.push(f)
    }
    socket.onclose = ({ code }) => { clearTimeout(t); reject(new Error(`${name} 的 socket 被關閉：${code}`)) }
  })
  const me = await hello
  socket.onclose = null
  return { name, client, socket, frames, me }
}

async function waitFrame(p: Peer, type: string, ms = 3000): Promise<Frame> {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const f = p.frames.find((x) => x.type === type)
    if (f) return f
    await new Promise((r) => setTimeout(r, 50))
  }
  throw new Error(`${p.name} 在 ${ms}ms 內沒有收到 ${type}（收到：${p.frames.map((x) => x.type).join(',') || '無'}）`)
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const as = (p: Peer): void => setSupabaseForTests(p.client)

let A: Peer // demo（id 1），社群 1 的成員
let B: Peer // yuki（id 2），與 demo 已連結，不是社群 1 的成員

beforeAll(async () => {
  A = await connect('A(demo)', 'demo')
  B = await connect('B(yuki)', 'yuki')
}, 20000)

afterAll(async () => {
  for (const p of [A, B]) {
    p?.socket.close()
    await p?.client.removeAllChannels()
    await p?.client.auth.signOut({ scope: 'local' })
  }
  setSupabaseForTests(null)
})

describe('Realtime e2e（真實本機 Realtime）', () => {
  it('兩個 socket 各自訂閱自己的 user:<id> 頻道', () => {
    expect([A.me, B.me]).toEqual([1, 2])
  })

  it('B 送私訊後，A 在 3 秒內收到 dm.new 與 unread.update', async () => {
    as(B)
    const sent = await messagesSupabase.sendMessage(A.me, { body: 'realtime e2e 你好' })
    const dm = await waitFrame(A, 'dm.new')
    expect((dm.data.message as { id: number; body: string; sender_id: number }).id).toBe(sent.id)
    expect((dm.data.message as { body: string }).body).toBe('realtime e2e 你好')
    const unread = await waitFrame(A, 'unread.update')
    expect(typeof unread.data.total).toBe('number')
    expect(unread.data.total as number).toBeGreaterThanOrEqual(1)
    // 寄件者 B 也收到自己那則 dm.new（多裝置同步），但不會收到 unread.update
    await waitFrame(B, 'dm.new')
    expect(B.frames.some((f) => f.type === 'unread.update')).toBe(false)
  })

  it('markRead 會把 unread.update 推給讀訊息的人自己', async () => {
    as(A)
    A.frames.length = 0
    await messagesSupabase.markRead(B.me)
    const unread = await waitFrame(A, 'unread.update')
    expect(typeof unread.data.total).toBe('number')
  })

  it('社群訊息只推給成員：A（成員）收到 community.message，非成員 B 收不到', async () => {
    as(A)
    A.frames.length = 0
    B.frames.length = 0
    const m = await communityContentSupabase.sendCommunityMessage(1, { body: '給社群成員的訊息' })
    const got = await waitFrame(A, 'community.message')
    expect((got.data.message as { id: number }).id).toBe(m.id)
    await sleep(1500)
    expect(B.frames.filter((f) => f.type === 'community.message')).toEqual([])
  })

  it('B 嘗試訂閱 user:<A> 的私有頻道會失敗，也收不到 A 的任何事件', async () => {
    const spy = B.client.channel(`user:${A.me}`, { config: { private: true } })
    const events: unknown[] = []
    spy.on('broadcast', { event: '*' }, (e) => events.push(e))
    const status = await new Promise<string>((resolve) => {
      const t = setTimeout(() => resolve('NO_STATUS'), 5000)
      spy.subscribe((s) => {
        clearTimeout(t); resolve(s)
      })
    })
    expect(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']).toContain(status)
    // A 再收一則私訊：B 的偷聽頻道不能收到
    as(B)
    await messagesSupabase.sendMessage(A.me, { body: '不該被偷聽的訊息' })
    await waitFrame(A, 'dm.new')
    await sleep(1000)
    expect(events).toEqual([])
    await B.client.removeChannel(spy)
  })

  it('B 不能偽造推播：對 user:<A> 送 broadcast，A 收不到', async () => {
    A.frames.length = 0
    const forge = B.client.channel(`user:${A.me}`, { config: { private: true } })
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 3000)
      forge.subscribe((s) => { if (s) { clearTimeout(t); resolve() } })
    })
    await forge.send({ type: 'broadcast', event: 'dm.new', payload: { message: { id: 999999, body: '偽造' } } }).catch(() => undefined)
    await sleep(1500)
    expect(A.frames.filter((f) => f.type === 'dm.new')).toEqual([])
    await B.client.removeChannel(forge)
  })
})
