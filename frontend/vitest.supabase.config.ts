// 對本機 Supabase（supabase start）跑的整合測試；檔名 *.supabase.spec.ts，不含在 `npm test`。
import { execSync } from 'node:child_process'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

function localSupabaseEnv(): Record<string, string> {
  const out = execSync('supabase status -o env', { cwd: '..', encoding: 'utf8' })
  const env: Record<string, string> = {}
  for (const line of out.split('\n')) {
    const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line.trim())
    if (m?.[1]) env[m[1]] = m[2] ?? ''
  }
  return env
}

const status = localSupabaseEnv()
const url = status.API_URL ?? ''
// 避免整合測試誤打到雲端
if (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')) {
  throw new Error('vitest.supabase.config.ts：只允許本機 Supabase（http://127.0.0.1 或 http://localhost）')
}

export default defineConfig({
  // 不沿用 vite.config.ts：它的 test.exclude 會排除 *.supabase.spec.ts，而 mergeConfig 會把陣列相加
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.supabase.spec.ts'],
    fileParallelism: false, // 所有檔案共用同一個本機資料庫（寫入情境會改資料），不能平行
    globalSetup: ['./vitest.supabase.setup.ts'],
    environment: 'jsdom',
    passWithNoTests: true,
    env: {
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_ANON_KEY: status.ANON_KEY ?? '',
      VITE_API_MODE: 'supabase',
    },
  },
})
