// Seed 組裝（spec §12.9.7）：空資料庫 → 預設標籤 → 四個領域 seed → 設定 seq 與 seeded_on。
import { PRESET_TAGS } from '@/constants'
import type { TagCategory } from '@/api/types'
import { at, todayTaipei } from '../clock'
import { emptyDb, ensureTag, TABLE_NAMES } from '../db'
import type { MockDb, TableName } from '../schema'
import { seedCommunities } from './communities'
import { seedEvents } from './events'
import { seedPeople } from './people'
import { seedPosts } from './posts'

function seedPresetTags(db: MockDb): void {
  for (const [category, names] of Object.entries(PRESET_TAGS) as [TagCategory, string[]][]) {
    for (const name of names) {
      const tag = ensureTag(db, category, name)
      tag.is_preset = true
      tag.created_at = at(0, '00:00')
    }
  }
}

function setSeqFromRows(db: MockDb): void {
  for (const table of TABLE_NAMES) {
    const rows = db[table] as unknown as Array<{ id?: unknown }>
    const maxId = rows.reduce((m, r) => (typeof r.id === 'number' ? Math.max(m, r.id) : m), 0)
    db.seq[table as TableName] = maxId + 1
  }
}

/** 產生完整 demo 資料庫（確定性，不使用亂數）。 */
export function buildSeed(): MockDb {
  const db = emptyDb()
  seedPresetTags(db)
  seedPeople(db)
  seedPosts(db)
  seedCommunities(db)
  seedEvents(db)
  setSeqFromRows(db)
  db.seeded_on = todayTaipei()
  return db
}
