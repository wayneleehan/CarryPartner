import { describe, expect, it } from 'vitest'
import { emptyDb } from '../src/api/mock/db'
import { buildSeed } from '../src/api/mock/seed/index'
import type { MockDb, TableName } from '../src/api/mock/schema'
import { buildSeedSql } from './gen-seed-sql'

const db = buildSeed()
const sql = buildSeedSql(db)

describe('buildSeedSql', () => {
  it('25 個 seed 帳號各一筆 insert into auth.users 與 auth.identities', () => {
    expect(sql.match(/insert into auth\.users/g)).toHaveLength(25)
    expect(sql.match(/insert into auth\.identities/g)).toHaveLength(25)
  })

  it('帳號用 <username>@example.test、固定 profile id、指定 username，且 GoTrue 的 token 欄位不是 NULL', () => {
    expect(sql).toContain("'demo@example.test'")
    expect(sql).toContain('"seed_profile_id":1')
    expect(sql).toContain('"username":"demo"')
    expect(sql).toContain("now(), '', '', '', '');")
    expect(sql).not.toMatch(/@(gmail|g\.nccu\.edu\.tw)/)
  })

  it('不含字面日期時間（一律以 app.now_tpe() 為基準的內嵌相對天數；supabase CLI 以 batch 套用 seed，不能用 pg_temp 函式）', () => {
    expect(sql.match(/\d{4}-\d{2}-\d{2}T/g)).toBeNull()
    expect(sql).toMatch(/\(\(app\.now_tpe\(\)::date \+ \(-?\d+\)\) \+ '\d{2}:\d{2}:\d{2}'::time\)::timestamp\(0\)/)
    expect(sql).not.toContain('pg_temp')
  })

  it('第一個陳述式是 guard：auth.users 已有 google 帳號（真實專案）就 raise', () => {
    const statements = sql.split('\n').filter((l) => l !== '' && !l.startsWith('--'))
    expect(statements[0]).toBe('do $guard$')
    const end = sql.indexOf('$guard$;')
    expect(end).toBeGreaterThan(-1)
    const guard = sql.slice(sql.indexOf('do $guard$'), end)
    expect(guard).toContain("raw_app_meta_data ->> 'provider' = 'google'")
    expect(guard).toContain("i.provider = 'google'")
    expect(guard).toContain('raise exception')
    expect(end).toBeLessThan(sql.indexOf("'allow_password_login', true"))
    expect(end).toBeLessThan(sql.indexOf('insert into auth.users'))
  })

  it('開放本機密碼登入的 dev flag 在 auth.users 之前寫入', () => {
    const flag = sql.indexOf("'allow_password_login', true")
    expect(flag).toBeGreaterThan(-1)
    expect(flag).toBeLessThan(sql.indexOf('insert into auth.users'))
  })

  it('每張有 id 的表都有一行 setval', () => {
    const tablesWithId: TableName[] = []
    for (const [name, rows] of Object.entries(db)) {
      if (Array.isArray(rows) && rows.length > 0 && 'id' in (rows[0] as object)) tablesWithId.push(name as TableName)
    }
    expect(tablesWithId.length).toBeGreaterThanOrEqual(15)
    for (const t of tablesWithId) {
      const target = t === 'users' ? 'profiles' : t
      expect(sql).toContain(`pg_get_serial_sequence('public.${target}', 'id')`)
    }
    // 沒有複合主鍵表的 setval
    expect(sql).not.toContain("pg_get_serial_sequence('public.post_tags'")
  })

  it('每張表的資料筆數與 mock 相同（以 values 行數估算）', () => {
    const countRows = (table: string): number => {
      const m = sql.match(new RegExp(`insert into public\\.${table} \\([^)]*\\) values\\n([\\s\\S]*?);\\n`))
      return m ? (m[1] ?? '').split('\n(').length : 0
    }
    expect(countRows('tags')).toBe(db.tags.length)
    expect(countRows('messages')).toBe(db.messages.length)
    expect(countRows('events')).toBe(db.events.length)
  })

  it('停用 updated_at trigger 才更新 profiles，之後恢復', () => {
    const off = sql.indexOf('disable trigger profiles_touch_updated_at')
    const on = sql.indexOf('enable trigger profiles_touch_updated_at')
    expect(off).toBeGreaterThan(-1)
    expect(on).toBeGreaterThan(off)
    expect(sql.match(/update public\.profiles set/g)).toHaveLength(25)
  })

  it('單引號全部跳脫，陣列欄位輸出為 text[]', () => {
    const tiny: MockDb = { ...emptyDb(), users: [], tags: [] }
    tiny.tags.push({
      id: 1, name: "it's", name_key: "it's", category: 'skill', is_preset: false, created_by: null, created_at: '2026-01-01T00:00:00',
    })
    tiny.seeded_on = '2026-01-01'
    const out = buildSeedSql(tiny)
    expect(out).toContain("'it''s'")
    expect(out).toContain("((app.now_tpe()::date + (0)) + '00:00:00'::time)::timestamp(0)")
    expect(sql).toContain('::text[]')
    // 去掉合法的 '' 與字串內容後，不應殘留落單的引號：逐行檢查引號數為偶數
    for (const line of sql.split('\n')) {
      if (line.startsWith('insert into auth') || line.startsWith('update public.profiles')) {
        expect((line.match(/'/g) ?? []).length % 2).toBe(0)
      }
    }
  })

  it('mock 欄位與產生器不一致時拒絕輸出', () => {
    const bad = buildSeed()
    ;(bad.tags[0] as unknown as Record<string, unknown>).extra = 1
    expect(() => buildSeedSql(bad)).toThrow(/tags 欄位與 seed 產生器不一致/)
  })

  it('demo 圖片路徑原樣保留（assetUrl 會加上 base path）', () => {
    expect(sql).toContain("'/demo/avatar-01.jpg'")
    expect(sql).toMatch(/'\/demo\/cover-\d\d\.jpg'/)
    expect(sql).toMatch(/'\/demo\/community-\d\.jpg'/)
  })
})
