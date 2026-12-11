import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { ref } from 'vue'
import { ApiError } from '@/api/errors'
import {
  completeGoalItem,
  listGoals,
  uncompleteGoalItem,
} from '@/api/communityContent'
import type { CommunityDetail, Goal } from '@/api/types'
import { CommunityKey, type CommunityContext } from '@/composables/useCommunityContext'
import { useToastStore } from '@/stores/toast'
import CommunityGoalsTab from './CommunityGoalsTab.vue'

vi.mock('@/api/communityContent', () => ({
  listGoals: vi.fn(),
  createGoal: vi.fn(),
  deleteGoal: vi.fn(),
  addGoalItem: vi.fn(),
  deleteGoalItem: vi.fn(),
  completeGoalItem: vi.fn(),
  uncompleteGoalItem: vi.fn(),
}))

const owner = {
  id: 1,
  username: 'me',
  nickname: '我',
  avatar_url: null,
  school: '',
  department: '',
  grade: '' as const,
}

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 7,
    community_id: 3,
    title: '期中考前完成初級會計 Ch1–Ch6',
    description: '',
    due_date: '2026-12-31',
    created_by: owner,
    created_at: '2026-12-01T10:00:00',
    items: [
      { id: 70, title: 'Ch1', position: 0, completed_count: 1, completed_by_me: false },
      { id: 71, title: 'Ch2', position: 1, completed_count: 0, completed_by_me: false },
    ],
    member_count: 3,
    progress: 0.167,
    my_progress: 0,
    ...overrides,
  }
}

function makeCommunity(role: CommunityDetail['my_role']): CommunityDetail {
  return { id: 3, my_role: role } as unknown as CommunityDetail
}

let wrapper: VueWrapper | undefined

function mountTab(role: CommunityDetail['my_role'] = 'member') {
  const ctx: CommunityContext = {
    community: ref<CommunityDetail | null>(makeCommunity(role)),
    reload: vi.fn(async () => {}),
  }
  wrapper = mount(CommunityGoalsTab, {
    global: {
      provide: { [CommunityKey as symbol]: ctx },
    },
  })
  return wrapper
}

beforeEach(() => {
  vi.clearAllMocks()
  wrapper?.unmount()
  wrapper = undefined
})

describe('CommunityGoalsTab', () => {
  it('顯示整體進度與我的進度', async () => {
    vi.mocked(listGoals).mockResolvedValue([makeGoal()])
    const w = mountTab()
    await flushPromises()

    const bars = w.findAll('.progress-track')
    expect(bars).toHaveLength(2)
    expect(bars[0].attributes('aria-valuenow')).toBe('17')
    expect(bars[1].attributes('aria-valuenow')).toBe('0')
    expect(w.text()).toContain('1/3 人完成')
  })

  it('勾選項目會樂觀更新，失敗時回滾並顯示 toast', async () => {
    vi.mocked(listGoals).mockResolvedValue([makeGoal()])
    let reject: (err: unknown) => void = () => {}
    vi.mocked(completeGoalItem).mockReturnValue(
      new Promise<Goal>((_, r) => {
        reject = r
      }),
    )
    const w = mountTab()
    await flushPromises()

    const box = w.findAll('input[type="checkbox"]')[0]
    await box.setValue(true)
    // 送出中：立即反映，且該項目暫停
    expect(completeGoalItem).toHaveBeenCalledWith(3, 70)
    expect(w.findAll('.progress-track')[1].attributes('aria-valuenow')).toBe('50')
    expect((w.findAll('input[type="checkbox"]')[0].element as HTMLInputElement).disabled).toBe(true)

    reject(new ApiError(409, 'x', '網路錯誤'))
    await flushPromises()

    expect((w.findAll('input[type="checkbox"]')[0].element as HTMLInputElement).checked).toBe(false)
    expect(w.findAll('.progress-track')[1].attributes('aria-valuenow')).toBe('0')
    expect(useToastStore().items.some((t) => t.text === '網路錯誤')).toBe(true)
  })

  it('成功時以伺服器回傳的目標為準', async () => {
    vi.mocked(listGoals).mockResolvedValue([makeGoal()])
    const w = mountTab()
    await flushPromises()

    // 目前沒有完成，點擊後呼叫 complete（不是 uncomplete）
    vi.mocked(completeGoalItem).mockResolvedValue(
      makeGoal({
        items: [
          { id: 70, title: 'Ch1', position: 0, completed_count: 2, completed_by_me: true },
          { id: 71, title: 'Ch2', position: 1, completed_count: 0, completed_by_me: false },
        ],
        progress: 0.333,
        my_progress: 0.5,
      }),
    )
    await w.findAll('input[type="checkbox"]')[0].setValue(true)
    await flushPromises()

    expect(uncompleteGoalItem).not.toHaveBeenCalled()
    expect(w.text()).toContain('2/3 人完成')
    expect(w.findAll('.progress-track')[1].attributes('aria-valuenow')).toBe('50')
  })

  it('非成員只顯示加入提示，不載入目標', async () => {
    const w = mountTab(null)
    await flushPromises()

    expect(listGoals).not.toHaveBeenCalled()
    expect(w.text()).toContain('加入社群後才能查看')
  })
})
