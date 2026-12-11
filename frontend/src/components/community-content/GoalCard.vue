<script setup lang="ts">
import { ref } from 'vue'
import PillButton from '@/components/ui/PillButton.vue'
import ProgressBar from '@/components/ui/ProgressBar.vue'
import TextField from '@/components/ui/TextField.vue'
import type { Goal, GoalItem } from '@/api/types'

const emit = defineEmits<{
  toggle: [item: GoalItem]
  addItem: [title: string]
  deleteItem: [item: GoalItem]
  delete: [goal: Goal]
}>()

const newItem = ref('')
const props = withDefaults(
  defineProps<{
    goal: Goal
    canManage: boolean
    /** 正在送出中的項目 id（該項目的勾選與刪除暫停） */
    pendingItemIds: ReadonlySet<number>
    /** 新增項目送出中（防止重複新增） */
    adding?: boolean
  }>(),
  { adding: false },
)

function submitItem(): void {
  const title = newItem.value.trim()
  if (!title || props.adding) return
  emit('addItem', title)
  newItem.value = ''
}

function formatDue(date: string): string {
  return date.replace(/-/g, '/')
}
</script>

<template>
  <article class="goal">
    <header class="goal__head">
      <div class="goal__title-row">
        <h3 class="goal__title">{{ goal.title }}</h3>
        <p v-if="goal.due_date" class="goal__due">截止 {{ formatDue(goal.due_date) }}</p>
      </div>
      <p v-if="goal.description" class="goal__desc">{{ goal.description }}</p>
      <p class="goal__by">由 {{ goal.created_by.nickname }} 建立・{{ goal.member_count }} 位成員</p>
    </header>

    <div class="goal__progress">
      <ProgressBar :value="goal.progress" label="整體完成" />
      <ProgressBar :value="goal.my_progress" label="我的進度" />
    </div>

    <ul class="goal__items" aria-label="待完成項目">
      <li v-for="item in goal.items" :key="item.id" class="goal-item">
        <label class="goal-item__check" :class="{ 'is-pending': pendingItemIds.has(item.id) }">
          <input
            type="checkbox"
            class="goal-item__box"
            :checked="item.completed_by_me"
            :disabled="pendingItemIds.has(item.id)"
            @change="emit('toggle', item)"
          />
          <span class="goal-item__title" :class="{ 'is-done': item.completed_by_me }">
            {{ item.title }}
          </span>
        </label>
        <span class="goal-item__count">{{ item.completed_count }}/{{ goal.member_count }} 人完成</span>
        <PillButton
          v-if="canManage"
          variant="ghost"
          size="sm"
          :disabled="pendingItemIds.has(item.id)"
          :aria-label="`刪除項目：${item.title}`"
          @click="emit('deleteItem', item)"
        >
          刪除
        </PillButton>
      </li>
      <li v-if="goal.items.length === 0" class="goal-item goal-item--empty">尚未拆分項目</li>
    </ul>

    <form v-if="canManage" class="goal__add" @submit.prevent="submitItem">
      <TextField v-model="newItem" label="新增項目" :maxlength="100" :disabled="adding" placeholder="例如：Ch1 會計恆等式" />
      <PillButton type="submit" variant="outline" size="sm" :disabled="!newItem.trim() || adding" :loading="adding">
        新增項目
      </PillButton>
    </form>

    <div v-if="canManage" class="goal__foot">
      <PillButton variant="ghost" size="sm" @click="emit('delete', goal)">刪除目標</PillButton>
    </div>
  </article>
</template>

<style scoped>
.goal {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.goal__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
}

.goal__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.goal__due,
.goal__by {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.goal__desc {
  margin: 8px 0 0;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.goal__by {
  margin-top: 6px;
}

.goal__progress {
  display: grid;
  gap: 14px;
}

.goal__items {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}

.goal-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 4px 12px;
  padding: 4px 0;
  border-bottom: 1px solid var(--line);
}

.goal-item--empty {
  display: block;
  padding: 12px 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.goal-item__check {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
  min-width: 0;
  cursor: pointer;
}

.goal-item__check.is-pending {
  opacity: 0.6;
  cursor: progress;
}

.goal-item__box {
  flex: none;
  width: 20px;
  height: 20px;
  accent-color: var(--ink);
}

.goal-item__title {
  min-width: 0;
  overflow-wrap: anywhere;
}

.goal-item__title.is-done {
  color: var(--muted);
  text-decoration: line-through;
}

.goal-item__count {
  grid-column: 1 / -1;
  padding-left: 32px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.goal__add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
}

.goal__add > :first-child {
  flex: 1 1 220px;
  min-width: 0;
}

.goal__foot {
  display: flex;
  justify-content: flex-end;
}

@media (min-width: 768px) {
  .goal {
    padding: var(--sp-6);
  }
}
</style>
