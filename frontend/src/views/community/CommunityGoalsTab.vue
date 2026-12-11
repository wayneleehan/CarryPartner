<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  addGoalItem,
  completeGoalItem,
  createGoal,
  deleteGoal,
  deleteGoalItem,
  listGoals,
  uncompleteGoalItem,
} from '@/api/communityContent'
import type { Goal, GoalCreateIn, GoalItem } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import { useToastStore } from '@/stores/toast'
import GoalCard from '@/components/community-content/GoalCard.vue'
import GoalFormModal from '@/components/community-content/GoalFormModal.vue'
import { applyCompletion } from '@/components/community-content/goalMath'
import { errorMessage } from '@/components/community-content/errorMessage'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

const { community } = useCommunityContext()
const toast = useToastStore()

const communityId = computed(() => community.value?.id ?? null)
const isMember = computed(() => community.value?.my_role != null)
const isAdmin = computed(() => {
  const role = community.value?.my_role
  return role === 'owner' || role === 'admin'
})

const goals = ref<Goal[]>([])
const loading = ref(false)
const loadError = ref('')
// 送出中的項目（勾選或刪除時暫停該項目，避免競態）
const pendingItemIds = reactive(new Set<number>())
// 新增項目送出中的目標（防止重複新增）
const addingGoalIds = reactive(new Set<number>())

/** 等待期間社群已切換時，丟棄舊社群的回應。 */
const isStale = (cid: number): boolean => communityId.value !== cid

function findGoal(id: number): Goal | undefined {
  return goals.value.find((g) => g.id === id)
}

function replaceGoal(next: Goal): void {
  goals.value = goals.value.map((g) => (g.id === next.id ? next : g))
}

async function load(): Promise<void> {
  const cid = communityId.value
  if (cid === null || !isMember.value) return
  loading.value = true
  loadError.value = ''
  try {
    const list = await listGoals(cid)
    if (isStale(cid)) return
    goals.value = list
  } catch (err) {
    if (isStale(cid)) return
    loadError.value = errorMessage(err)
  } finally {
    if (!isStale(cid)) loading.value = false
  }
}

watch(
  () => [communityId.value, isMember.value] as const,
  (next, prev) => {
    const [cid, member] = next
    if (!prev || cid !== prev[0]) goals.value = []
    if (cid !== null && member) void load()
  },
  { immediate: true },
)

/**
 * 勾選／取消勾選：先樂觀更新（進度即時變動），失敗時只回滾這一個項目，
 * 成功時以伺服器回傳的目標為準。
 */
async function toggleItem(goal: Goal, item: GoalItem): Promise<void> {
  const cid = communityId.value
  const current = findGoal(goal.id)
  if (cid === null || !current || pendingItemIds.has(item.id)) return
  const target = current.items.find((i) => i.id === item.id)
  if (!target) return
  const done = !target.completed_by_me

  pendingItemIds.add(item.id)
  replaceGoal(applyCompletion(current, item.id, done))
  try {
    const updated = done
      ? await completeGoalItem(cid, item.id)
      : await uncompleteGoalItem(cid, item.id)
    if (!isStale(cid)) replaceGoal(updated)
  } catch (err) {
    if (!isStale(cid)) {
      const latest = findGoal(goal.id)
      if (latest) replaceGoal(applyCompletion(latest, item.id, !done))
      toast.push({ text: errorMessage(err), kind: 'error' })
    }
  } finally {
    pendingItemIds.delete(item.id)
  }
}

// 建立目標（管理員）
const formOpen = ref(false)
const saving = ref(false)

async function onCreate(payload: GoalCreateIn): Promise<void> {
  const cid = communityId.value
  if (cid === null || saving.value) return
  saving.value = true
  try {
    const created = await createGoal(cid, payload)
    if (isStale(cid)) return
    goals.value = [created, ...goals.value]
    formOpen.value = false
    toast.push({ text: '目標已建立', kind: 'success' })
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    saving.value = false
  }
}

async function onAddItem(goal: Goal, title: string): Promise<void> {
  const cid = communityId.value
  if (cid === null || addingGoalIds.has(goal.id)) return
  addingGoalIds.add(goal.id)
  try {
    const updated = await addGoalItem(cid, goal.id, { title })
    if (!isStale(cid)) replaceGoal(updated)
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    addingGoalIds.delete(goal.id)
  }
}

// 刪除確認（目標或項目）
type PendingDelete = { kind: 'goal'; goal: Goal } | { kind: 'item'; goal: Goal; item: GoalItem }
const pendingDelete = ref<PendingDelete | null>(null)

const confirmMessage = computed(() => {
  const p = pendingDelete.value
  if (!p) return ''
  if (p.kind === 'goal') return `確定要刪除目標「${p.goal.title}」嗎？所有成員的進度紀錄會一併移除。`
  return `確定要刪除項目「${p.item.title}」嗎？`
})

function askDeleteGoal(goal: Goal): void {
  pendingDelete.value = { kind: 'goal', goal }
}

function askDeleteItem(goal: Goal, item: GoalItem): void {
  pendingDelete.value = { kind: 'item', goal, item }
}

async function confirmDelete(): Promise<void> {
  const cid = communityId.value
  const p = pendingDelete.value
  pendingDelete.value = null
  if (cid === null || !p) return
  try {
    if (p.kind === 'goal') {
      await deleteGoal(cid, p.goal.id)
      if (isStale(cid)) return
      goals.value = goals.value.filter((g) => g.id !== p.goal.id)
      toast.push({ text: '目標已刪除', kind: 'success' })
    } else {
      if (pendingItemIds.has(p.item.id)) return
      pendingItemIds.add(p.item.id)
      try {
        const updated = await deleteGoalItem(cid, p.item.id)
        if (!isStale(cid)) replaceGoal(updated)
      } finally {
        pendingItemIds.delete(p.item.id)
      }
    }
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  }
}
</script>

<template>
  <section class="goals">
    <SectionHeading title="目標與進度" :level="3">
      <template v-if="isAdmin && isMember" #actions>
        <PillButton variant="outline" size="sm" @click="formOpen = true">建立目標</PillButton>
      </template>
    </SectionHeading>

    <EmptyState
      v-if="community && !isMember"
      title="加入社群後才能查看"
      text="社群目標進度只開放給成員。"
    />

    <div v-else-if="!community || loading" class="goals__skeleton" aria-busy="true">
      <Skeleton shape="tile" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="loadError" title="無法載入目標" :text="loadError">
      <template #action>
        <PillButton variant="outline" size="sm" @click="load">重試</PillButton>
      </template>
    </EmptyState>

    <EmptyState
      v-else-if="goals.length === 0"
      title="還沒有共同目標"
      :text="isAdmin ? '建立目標並拆成幾個項目，讓大家一起完成。' : '管理員建立目標後會顯示在這裡。'"
    />

    <div v-else class="goals__grid">
      <GoalCard
        v-for="g in goals"
        :key="g.id"
        :goal="g"
        :can-manage="isAdmin"
        :pending-item-ids="pendingItemIds"
        :adding="addingGoalIds.has(g.id)"
        @toggle="(item) => toggleItem(g, item)"
        @add-item="(title) => onAddItem(g, title)"
        @delete-item="(item) => askDeleteItem(g, item)"
        @delete="askDeleteGoal"
      />
    </div>

    <GoalFormModal :open="formOpen" :saving="saving" @close="formOpen = false" @submit="onCreate" />

    <ConfirmDialog
      :open="pendingDelete !== null"
      :title="pendingDelete?.kind === 'goal' ? '刪除目標' : '刪除項目'"
      :message="confirmMessage"
      confirm-text="刪除"
      danger
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </section>
</template>

<style scoped>
.goals {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 24px;
}

.goals__skeleton {
  display: grid;
  gap: 12px;
  padding: 16px 0;
}

.goals__grid {
  display: grid;
  gap: var(--gap);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
}
</style>
