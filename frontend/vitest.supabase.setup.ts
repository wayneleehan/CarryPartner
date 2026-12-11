// 整合測試前先把「本機」資料庫重設成 seed 狀態：寫入情境會留下資料（訊息、邀請…），不重設就無法重複執行。
// vitest.supabase.config.ts 已確認 API_URL 是本機；這裡只呼叫 `supabase db reset`（不帶 --linked，絕不會碰雲端）。
// db reset 會重啟本機 containers；Realtime 比其他服務慢，要等它的 websocket 真的連得上才開始測。
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

async function realtimeReady(url: string, key: string): Promise<boolean> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${key}&vsn=1.0.0`)
    const t = setTimeout(() => { ws.close(); resolve(false) }, 3000)
    ws.onopen = () => { clearTimeout(t); ws.close(); resolve(true) }
    ws.onerror = () => { clearTimeout(t); resolve(false) }
  })
}

export default async function setup(): Promise<void> {
  if (process.env.SUPABASE_SKIP_DB_RESET === '1') return
  try {
    execSync('supabase db reset', { cwd: '..', stdio: 'ignore' })
  } catch {
    // CLI 在最後的「重啟 containers 健康檢查」偶爾回 502 而 exit 1；資料庫已經重設完成（migration＋seed 在重啟之前套用）。
    // 真正的就緒與否由下面的 Realtime 輪詢判斷。
  }
  const env: Record<string, string> = {}
  for (const line of execSync('supabase status -o env', { cwd: '..', encoding: 'utf8' }).split('\n')) {
    const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim())
    if (m?.[1]) env[m[1]] = m[2] ?? ''
  }
  const url = env.API_URL ?? ''
  const key = env.ANON_KEY ?? ''
  if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) throw new Error('只允許本機 Supabase')
  // Kong 會快取 upstream 位址；Realtime container 重啟後換了 IP 時，Kong 會一直回 502／connection refused
  // （CLI 的 db reset 因此偶爾 exit 1）。等 15 秒仍連不上就重啟本機 Kong（只動本機 container）。
  const project = /^project_id\s*=\s*"(.+)"/m.exec(readFileSync('../supabase/config.toml', 'utf8'))?.[1] ?? ''
  for (let i = 0; i < 40; i++) {
    if (await realtimeReady(url, key)) return
    if (i === 8 && project) execSync(`docker restart supabase_kong_${project}`, { stdio: 'ignore' })
    await new Promise((r) => setTimeout(r, 1500))
  }
  throw new Error('supabase db reset 之後 Realtime 60 秒內沒有恢復')
}
