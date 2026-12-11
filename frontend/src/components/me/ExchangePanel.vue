<script setup lang="ts">
import { ref } from 'vue'
import { deleteExchange, listExchanges } from '@/api/calendar'
import { ApiError } from '@/api/errors'
import type { ExchangeRecord } from '@/api/types'
import { formatDateTime } from '@/utils/format'
import { useToastStore } from '@/stores/toast'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import PillButton from '@/components/ui/PillButton.vue'
import ExchangeFormModal from './ExchangeFormModal.vue'
import PanelStatus from './PanelStatus.vue'
import { useLoader } from './useLoader'

// 新增或刪除交流紀錄後，通知父層更新統計（完成交流數）
const emit = defineEmits<{ changed: [] }>()

const toast = useToastStore()
const { data, loading, error, load } = useLoader<ExchangeRecord[]>(() => listExchanges(), [])

const formOpen = ref(false)
const pendingDelete = ref<ExchangeRecord | null>(null)
const deleting = ref(false)

function onSaved(): void {
  formOpen.value = false
  toast.push({ text: '已新增交流紀錄', kind: 'success' })
  void load()
  emit('changed')
}

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  if (!target || deleting.value) return
  deleting.value = true
  try {
    await deleteExchange(target.id)
    pendingDelete.value = null
    data.value = data.value.filter((r) => r.id !== target.id)
    toast.push({ text: '已刪除交流紀錄', kind: 'success' })
    emit('changed')
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '刪除失敗，請稍後再試', kind: 'error' })
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="exchanges">
    <div class="exchanges-head">
      <p class="exchanges-note">記錄實際完成的合作與交流，會計入你的「完成交流」次數。</p>
      <PillButton size="sm" variant="outline" @click="formOpen = true">新增交流紀錄</PillButton>
    </div>

    <PanelStatus
      :loading="loading"
      :error="error"
      :empty="data.length === 0"
      empty-title="還沒有交流紀錄"
      empty-text="完成一次交流後，記錄下來就能累積你的合作次數。"
      @retry="load"
    >
      <ul class="exchange-list">
        <li v-for="record in data" :key="record.id" class="exchange-row">
          <div class="exchange-main">
            <p class="exchange-date">{{ formatDateTime(record.happened_at) }}</p>
            <h3 class="exchange-title">{{ record.title }}</h3>
            <p class="exchange-meta">
              <span v-if="record.partner">與 {{ record.partner.nickname }}</span>
              <span v-if="record.partner && record.event">・</span>
              <span v-if="record.event">{{ record.event.title }}</span>
            </p>
            <p v-if="record.note" class="exchange-note">{{ record.note }}</p>
            <p v-if="!record.recorded_by_me" class="exchange-meta">
              由 {{ record.partner?.nickname ?? '對方' }} 記錄
            </p>
          </div>
          <PillButton
            v-if="record.recorded_by_me"
            size="sm"
            variant="ghost"
            @click="pendingDelete = record"
          >
            刪除
          </PillButton>
        </li>
      </ul>
    </PanelStatus>

    <ExchangeFormModal :open="formOpen" @close="formOpen = false" @saved="onSaved" />

    <ConfirmDialog
      :open="pendingDelete !== null"
      title="刪除交流紀錄"
      message="刪除後無法復原，完成交流次數也會減少。"
      confirm-text="刪除"
      danger
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </div>
</template>

<style scoped>
.exchanges-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 24px;
}

.exchanges-note {
  color: var(--muted);
  font-size: var(--fs-small);
}

.exchange-list {
  border-top: 1px solid var(--line-strong);
}

.exchange-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  padding: 20px 0;
  border-bottom: 1px solid var(--line);
}

.exchange-main {
  min-width: 0;
  display: grid;
  gap: 6px;
}

.exchange-date,
.exchange-meta {
  color: var(--muted);
  font-size: var(--fs-small);
}

.exchange-title {
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.exchange-note {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
