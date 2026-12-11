<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { PhCheckCircle, PhProhibit, PhWarningCircle } from '@phosphor-icons/vue'
import { listReports, resolveReport, setUserActive } from '@/api/admin'
import { ApiError } from '@/api/errors'
import type { AdminReport } from '@/api/types'
import { REPORT_REASON_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import { fromNow } from '@/utils/format'
import Avatar from '@/components/ui/Avatar.vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextArea from '@/components/ui/TextArea.vue'
import Tabs from '@/components/ui/Tabs.vue'
import PanelStatus from '@/components/me/PanelStatus.vue'
import SubPageBar from '@/components/me/SubPageBar.vue'

const PAGE_SIZE = 10
const NOTE_MAX = 500
const TABS = [
  { key: 'open', label: '待處理' },
  { key: 'resolved', label: '已處理' },
]

const toast = useToastStore()
const tab = ref<'open' | 'resolved'>('open')
const page = ref(1)
const items = ref<AdminReport[]>([])
const total = ref(0)
const loading = ref(true)
const error = ref('')
const busyUserId = ref<number | null>(null)
let seq = 0

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))

async function load(): Promise<void> {
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const out = await listReports({ status: tab.value, page: page.value, page_size: PAGE_SIZE })
    if (current !== seq) return
    // 最後一頁被處理光時退回前一頁
    if (out.items.length === 0 && out.total > 0 && page.value > 1) {
      page.value -= 1
      return void load()
    }
    items.value = out.items
    total.value = out.total
  } catch (e) {
    if (current === seq) error.value = e instanceof ApiError ? e.detail : '載入失敗，請稍後再試'
  } finally {
    if (current === seq) loading.value = false
  }
}

onMounted(() => void load())
watch(tab, () => {
  page.value = 1
  void load()
})

function go(delta: number): void {
  page.value = Math.min(pageCount.value, Math.max(1, page.value + delta))
  void load()
}

// ----- 處理（略過／停用）：同一個確認對話框，附備註 -----
const pending = ref<{ report: AdminReport; action: 'dismiss' | 'suspend' } | null>(null)
const note = ref('')
const saving = ref(false)
const dialogError = ref('')

function openResolve(report: AdminReport, action: 'dismiss' | 'suspend'): void {
  pending.value = { report, action }
  note.value = ''
  dialogError.value = ''
}

/** 被檢舉者已停用但檢舉仍 open：只需把檢舉標為已處理（後端對已停用者冪等）。 */
const markOnly = computed(() => pending.value?.action === 'suspend' && !pending.value.report.target_is_active)

function resolveToast(p: { report: AdminReport; action: 'dismiss' | 'suspend' }): string {
  if (p.action === 'dismiss') return '已略過這筆檢舉'
  return p.report.target_is_active ? `已停用 ${p.report.target.nickname}` : '已標記為已處理'
}

function closeResolve(): void {
  if (!saving.value) pending.value = null
}

async function confirmResolve(): Promise<void> {
  const p = pending.value
  if (!p || saving.value) return
  saving.value = true
  dialogError.value = ''
  try {
    await resolveReport(p.report.id, { action: p.action, note: note.value.trim() })
    pending.value = null
    toast.push({ text: resolveToast(p), kind: 'success' })
    await load()
  } catch (e) {
    dialogError.value = e instanceof ApiError ? e.detail : '操作失敗，請稍後再試'
  } finally {
    saving.value = false
  }
}

async function restore(report: AdminReport): Promise<void> {
  if (busyUserId.value !== null) return
  busyUserId.value = report.target.id
  try {
    await setUserActive(report.target.id, true)
    toast.push({ text: `已恢復 ${report.target.nickname}`, kind: 'success' })
    await load()
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '操作失敗，請稍後再試', kind: 'error' })
  } finally {
    busyUserId.value = null
  }
}

function resultLabel(r: AdminReport): string {
  return r.status === 'actioned' ? '已停用帳號' : '已略過'
}
const sub = (u: { school: string; department: string }): string => [u.school, u.department].filter(Boolean).join('・')
</script>

<template>
  <section class="admin container">
    <header class="admin-head">
      <SubPageBar title="檢舉管理" to="/me/settings" back-label="設定" />
    </header>

    <Tabs v-model="tab" :tabs="TABS" aria-label="檢舉狀態" />

    <PanelStatus
      :loading="loading"
      :error="error"
      :empty="items.length === 0"
      :empty-title="tab === 'open' ? '沒有待處理的檢舉' : '還沒有已處理的檢舉'"
      :empty-text="tab === 'open' ? '新的檢舉會出現在這裡。' : undefined"
      @retry="load"
    >
      <ul class="report-list">
        <li v-for="r in items" :key="r.id" class="report" :data-testid="`report-${r.id}`">
          <div class="report-top">
            <span class="reason">{{ REPORT_REASON_LABELS[r.reason] }}</span>
            <span class="muted">{{ fromNow(r.created_at) }}</span>
            <span v-if="r.status !== 'open'" class="result">
              <PhCheckCircle :size="16" weight="fill" aria-hidden="true" />
              {{ resultLabel(r) }}
            </span>
          </div>

          <div class="person">
            <Avatar :src="r.target.avatar_url" :name="r.target.nickname" :size="44" />
            <div class="person-text">
              <p class="person-name">
                <RouterLink v-if="r.target_is_active" :to="`/users/${r.target.id}`">{{ r.target.nickname }}</RouterLink>
                <span v-else>{{ r.target.nickname }}</span>
                <span v-if="!r.target_is_active" class="inactive">
                  <PhProhibit :size="14" weight="bold" aria-hidden="true" />
                  已停用
                </span>
              </p>
              <p class="muted">{{ sub(r.target) || `@${r.target.username}` }}</p>
            </div>
            <p class="count" :class="{ 'count--many': r.target_report_count >= 3 }">
              <PhWarningCircle :size="16" aria-hidden="true" />
              累計被檢舉 {{ r.target_report_count }} 次
            </p>
          </div>

          <p class="detail">{{ r.detail || '（檢舉者沒有填寫說明）' }}</p>
          <p class="muted">檢舉者：{{ r.reporter.nickname }}（@{{ r.reporter.username }}）</p>
          <p v-if="r.resolution_note" class="note">處理備註：{{ r.resolution_note }}</p>

          <div class="actions">
            <template v-if="r.status === 'open'">
              <PillButton size="sm" variant="outline" @click="openResolve(r, 'dismiss')">略過</PillButton>
              <PillButton v-if="r.target_is_active" size="sm" variant="danger" @click="openResolve(r, 'suspend')">
                停用此帳號
              </PillButton>
              <PillButton v-else size="sm" variant="solid" @click="openResolve(r, 'suspend')">標記為已處理</PillButton>
            </template>
            <PillButton
              v-if="!r.target_is_active"
              size="sm"
              variant="outline"
              :loading="busyUserId === r.target.id"
              :aria-label="`恢復 ${r.target.nickname} 的帳號`"
              @click="restore(r)"
            >
              恢復帳號
            </PillButton>
          </div>
        </li>
      </ul>

      <nav v-if="pageCount > 1" class="pager" aria-label="分頁">
        <PillButton size="sm" variant="outline" :disabled="page <= 1" @click="go(-1)">上一頁</PillButton>
        <span class="muted">第 {{ page }} / {{ pageCount }} 頁</span>
        <PillButton size="sm" variant="outline" :disabled="page >= pageCount" @click="go(1)">下一頁</PillButton>
      </nav>
    </PanelStatus>

    <Modal
      :open="!!pending"
      :title="markOnly ? '標記為已處理？' : pending?.action === 'suspend' ? '停用這個帳號？' : '略過這筆檢舉？'"
      dialog-role="alertdialog"
      @close="closeResolve"
    >
      <form v-if="pending" class="dialog" @submit.prevent="confirmResolve">
        <p class="dialog-text">
          <template v-if="markOnly">
            <strong>{{ pending.report.target.nickname }}</strong> 的帳號已經停用，這筆檢舉會移到「已處理」。
          </template>
          <template v-else-if="pending.action === 'suspend'">
            停用後 <strong>{{ pending.report.target.nickname }}</strong> 無法登入或使用服務，也不會出現在推薦與搜尋中；之後可以恢復。
          </template>
          <template v-else>
            這筆檢舉會移到「已處理」，<strong>{{ pending.report.target.nickname }}</strong> 的帳號不受影響。
          </template>
        </p>
        <TextArea
          id="resolve-note"
          v-model="note"
          label="備註（選填）"
          :maxlength="NOTE_MAX"
          :rows="3"
          :error="dialogError"
          :disabled="saving"
        />
        <div class="dialog-actions">
          <PillButton variant="outline" data-autofocus :disabled="saving" @click="closeResolve">取消</PillButton>
          <PillButton
            type="submit"
            :variant="pending.action === 'suspend' && !markOnly ? 'danger' : 'solid'"
            :loading="saving"
          >
            {{ markOnly ? '確認標記' : pending.action === 'suspend' ? '確認停用' : '確認略過' }}
          </PillButton>
        </div>
      </form>
    </Modal>
  </section>
</template>

<style scoped>
.admin {
  display: grid;
  gap: var(--sp-4);
  align-content: start;
}

.report-list {
  display: grid;
  gap: var(--sp-3);
}

.report {
  display: grid;
  gap: var(--sp-3);
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-md);
}

.report-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2) var(--sp-3);
}

.reason {
  padding: 2px var(--sp-3);
  background: var(--fill);
  border-radius: var(--r-pill);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
}

.result {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  color: var(--accent-ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-semibold);
}

.person {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
}

.person-text {
  flex: 1;
  min-width: 0;
}

.person-name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  font-weight: var(--fw-semibold);
}

.person-name a {
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.inactive {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px var(--sp-2);
  color: var(--danger);
  border: 1px solid var(--danger);
  border-radius: var(--r-pill);
  font-size: var(--fs-xs);
  font-weight: var(--fw-semibold);
}

.count {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-2);
  font-size: var(--fs-small);
}

.count--many {
  color: var(--danger);
  font-weight: var(--fw-semibold);
}

.detail {
  color: var(--ink);
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.note {
  padding: var(--sp-2) var(--sp-3);
  background: var(--fill);
  border-radius: var(--r-sm);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.muted {
  color: var(--muted);
  font-size: var(--fs-small);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--sp-2);
}

.actions:empty {
  display: none;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-3);
  margin-top: var(--sp-4);
}

.dialog {
  display: grid;
  gap: var(--sp-4);
}

.dialog-text {
  color: var(--ink);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-2);
}
</style>
