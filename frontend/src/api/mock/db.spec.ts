import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESET_TAGS } from '@/constants'
import { todayTaipei } from './clock'

const KEY = 'cp_mock_db_v1'
const PRESET_COUNT = Object.values(PRESET_TAGS).flat().length

async function freshDb() {
  vi.resetModules()
  return import('./db')
}

describe('db', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T02:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    history.replaceState({}, '', '/')
    localStorage.clear()
  })

  it('非 test 模式：getDb() 與 resetMockDb() 會寫入 localStorage（含版本的 key）', async () => {
    vi.stubEnv('MODE', 'production')
    const db = await freshDb()
    expect(localStorage.getItem(KEY)).toBeNull()
    db.getDb()
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { version: number; tags: unknown[] }
    expect(saved.version).toBe(1)
    expect(saved.tags).toHaveLength(PRESET_COUNT)
    localStorage.removeItem(KEY)
    db.resetMockDb()
    expect(localStorage.getItem(KEY)).not.toBeNull()
  })

  it('?mock_reset=1 會丟棄已儲存的自訂資料並重新 seed', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        seeded_on: todayTaipei(),
        seq: {},
        tags: [{ id: 1, name: '自訂', name_key: '自訂', category: 'skill', is_preset: false, created_by: null, created_at: '2026-12-10T00:00:00' }],
      }),
    )
    history.replaceState({}, '', '/?mock_reset=1')
    const db = await freshDb()
    expect(db.getDb().tags.map((t) => t.name)).not.toContain('自訂')
    expect(db.getDb().tags.length).toBe(PRESET_COUNT)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('seed 建構期間呼叫 getDb() 會拋出清楚的錯誤（而非遞迴）', async () => {
    let reenter: (() => unknown) | null = null
    vi.doMock('./seed/index', () => ({
      buildSeed: () => {
        reenter?.()
        return {}
      },
    }))
    try {
      const db = await freshDb()
      reenter = db.getDb
      expect(() => db.getDb()).toThrow('seed 內請明確傳入 db')
    } finally {
      vi.doUnmock('./seed/index')
    }
  })

  it('模組載入時零副作用：不讀寫 localStorage', async () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem')
    const setSpy = vi.spyOn(Storage.prototype, 'setItem')
    await freshDb()
    expect(getSpy).not.toHaveBeenCalled()
    expect(setSpy).not.toHaveBeenCalled()
    getSpy.mockRestore()
    setSpy.mockRestore()
  })

  it('第一次 getDb() 才初始化，之後回傳同一份資料', async () => {
    const db = await freshDb()
    const first = db.getDb()
    expect(first).toBe(db.getDb())
    expect(first.seeded_on).toBe(todayTaipei())
    expect(first.tags.length).toBe(PRESET_COUNT)
    expect(first.tags.every((t) => t.is_preset)).toBe(true)
  })

  it('29 張表都是陣列，seq 與表同步', async () => {
    const db = await freshDb()
    const data = db.getDb()
    expect(db.TABLE_NAMES).toHaveLength(29)
    for (const t of db.TABLE_NAMES) {
      expect(Array.isArray(data[t])).toBe(true)
      expect(data.seq[t]).toBeGreaterThanOrEqual(1)
    }
  })

  it('resetMockDb 後資料回到初始狀態', async () => {
    const db = await freshDb()
    const data = db.getDb()
    data.tags.push({
      id: 9999,
      name: 'X',
      name_key: 'x',
      category: 'skill',
      is_preset: false,
      created_by: null,
      created_at: '2026-12-10T00:00:00',
    })
    expect(db.getDb().tags.length).toBe(PRESET_COUNT + 1)
    db.resetMockDb()
    expect(db.getDb().tags.length).toBe(PRESET_COUNT)
  })

  it('儲存的資料 seeded_on 不是今天時重新 seed', async () => {
    localStorage.setItem(
      KEY,
      JSON.stringify({ version: 1, seeded_on: '2000-01-01', seq: {}, tags: [{ id: 1 }] }),
    )
    const db = await freshDb()
    expect(db.getDb().tags.length).toBe(PRESET_COUNT)
  })

  it('seeded_on 是今天且版本相同時沿用儲存的資料', async () => {
    const db0 = await freshDb()
    const base = db0.emptyDb()
    base.seeded_on = todayTaipei()
    base.tags.push({
      id: 1,
      name: '自訂',
      name_key: '自訂',
      category: 'skill',
      is_preset: false,
      created_by: null,
      created_at: '2026-12-10T00:00:00',
    })
    localStorage.setItem(KEY, JSON.stringify(base))
    const db = await freshDb()
    expect(db.getDb().tags.map((t) => t.name)).toEqual(['自訂'])
  })

  it('壞掉的儲存值不會讓初始化失敗', async () => {
    localStorage.setItem(KEY, '{not json')
    const db = await freshDb()
    expect(db.getDb().tags.length).toBe(PRESET_COUNT)
  })

  it('nextId 回傳目前序號並遞增', async () => {
    const db = await freshDb()
    const data = db.emptyDb()
    expect(db.nextId('users', data)).toBe(1)
    expect(db.nextId('users', data)).toBe(2)
    expect(data.seq.users).toBe(3)
  })

  it('ensureTag 依 name_key 去重並沿用既有標籤', async () => {
    const db = await freshDb()
    const data = db.emptyDb()
    const a = db.ensureTag(data, 'skill', '  Python ')
    const b = db.ensureTag(data, 'skill', 'python')
    expect(b).toBe(a)
    expect(a.name).toBe('Python')
    expect(a.name_key).toBe('python')
    expect(a.is_preset).toBe(false)
    // 不同類別視為不同標籤
    const c = db.ensureTag(data, 'interest', 'python')
    expect(c.id).not.toBe(a.id)
    expect(data.tags).toHaveLength(2)
  })
})
