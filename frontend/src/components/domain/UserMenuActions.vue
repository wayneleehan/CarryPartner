<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref, useId, watch, type FunctionalComponent } from 'vue'
import { PhDotsThree } from '@phosphor-icons/vue'
import { blockUser, reportUser, unblockUser } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { ReportReason, UserSummary } from '@/api/types'
import { REPORT_REASON_LABELS } from '@/constants'
import { useToastStore } from '@/stores/toast'
import IconButton from '@/components/ui/IconButton.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import Modal from '@/components/ui/Modal.vue'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import TextArea from '@/components/ui/TextArea.vue'
import PillButton from '@/components/ui/PillButton.vue'

const DETAIL_MAX = 500

// 「更多」icon 用 bold 字重（§8.2）；IconButton 會把 size 等屬性傳進來
const MoreIcon: FunctionalComponent = (_, { attrs }) => h(PhDotsThree, { ...attrs, weight: 'bold' })

const REASON_OPTIONS = (Object.keys(REPORT_REASON_LABELS) as ReportReason[]).map((value) => ({
  value,
  label: REPORT_REASON_LABELS[value],
}))

const props = defineProps<{
  user: UserSummary
  isBlocked: boolean
}>()

const emit = defineEmits<{
  changed: [blocked: boolean]
}>()

const toast = useToastStore()

const blocked = ref(props.isBlocked)
watch(
  () => props.isBlocked,
  (next) => {
    blocked.value = next
  },
)

const root = ref<HTMLElement | null>(null)
const menuId = `${useId()}-menu`
const menuOpen = ref(false)
const confirmBlockOpen = ref(false)
const reportOpen = ref(false)
const reporting = ref(false)
const reasonChoice = ref<string[]>([])
const detail = ref('')

const selectedReason = computed(() => reasonChoice.value[0] as ReportReason | undefined)

function errorText(e: unknown): string {
  if (e instanceof ApiError) return e.detail
  return '操作失敗，請稍後再試'
}

// 觸發鈕是帶 aria-controls 的按鈕（IconButton 的 attrs 會落到 button 上）
function triggerEl(): HTMLElement | null {
  return root.value?.querySelector<HTMLElement>('[aria-controls]') ?? null
}

function closeMenu(returnFocus = false): void {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (returnFocus) triggerEl()?.focus()
}

function toggleMenu(): void {
  if (menuOpen.value) closeMenu()
  else menuOpen.value = true
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu(true)
}

function onDocumentPointerdown(event: PointerEvent): void {
  const target = event.target as Node | null
  if (target && root.value?.contains(target)) return
  closeMenu()
}

// 焦點移到選單外才關閉；relatedTarget 為 null（如 Safari 點按鈕不聚焦）時不關
function onFocusout(event: FocusEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && root.value && !root.value.contains(next)) closeMenu()
}

onMounted(() => {
  document.addEventListener('keydown', onDocumentKeydown)
  document.addEventListener('pointerdown', onDocumentPointerdown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
  document.removeEventListener('pointerdown', onDocumentPointerdown)
})

function onBlockClick(): void {
  menuOpen.value = false
  if (blocked.value) {
    void unblock()
  } else {
    confirmBlockOpen.value = true
  }
}

async function block(): Promise<void> {
  confirmBlockOpen.value = false
  try {
    await blockUser(props.user.id)
    blocked.value = true
    emit('changed', true)
    toast.push({ text: '已封鎖', kind: 'success' })
  } catch (e) {
    toast.push({ text: errorText(e), kind: 'error' })
  }
}

async function unblock(): Promise<void> {
  try {
    await unblockUser(props.user.id)
    blocked.value = false
    emit('changed', false)
    toast.push({ text: '已解除封鎖', kind: 'success' })
  } catch (e) {
    toast.push({ text: errorText(e), kind: 'error' })
  }
}

function openReport(): void {
  menuOpen.value = false
  reasonChoice.value = []
  detail.value = ''
  reportOpen.value = true
}

async function submitReport(): Promise<void> {
  const reason = selectedReason.value
  if (!reason || reporting.value) return
  reporting.value = true
  try {
    await reportUser({
      target_user_id: props.user.id,
      reason,
      detail: detail.value.trim(),
    })
    reportOpen.value = false
    toast.push({ text: '已送出檢舉，感謝你的回報', kind: 'success' })
  } catch (e) {
    toast.push({ text: errorText(e), kind: 'error' })
  } finally {
    reporting.value = false
  }
}
</script>

<template>
  <div ref="root" class="user-menu" @focusout="onFocusout">
    <IconButton
      :icon="MoreIcon"
      label="更多操作"
      :aria-expanded="menuOpen ? 'true' : 'false'"
      :aria-controls="menuId"
      @click="toggleMenu"
    />

    <ul v-show="menuOpen" :id="menuId" class="user-menu__list" aria-label="更多操作">
      <li>
        <button type="button" class="user-menu__item" @click="onBlockClick">
          {{ blocked ? '解除封鎖' : '封鎖' }}
        </button>
      </li>
      <li>
        <button type="button" class="user-menu__item" @click="openReport">檢舉</button>
      </li>
    </ul>

    <ConfirmDialog
      :open="confirmBlockOpen"
      title="封鎖使用者"
      message="封鎖後雙方的連結會解除，且無法互相邀請與私訊"
      confirm-text="封鎖"
      danger
      @confirm="block"
      @cancel="confirmBlockOpen = false"
    />

    <Modal :open="reportOpen" title="檢舉使用者" @close="reportOpen = false">
      <div class="report">
        <fieldset class="report__field">
          <legend class="report__label">檢舉原因<span aria-hidden="true"> *</span></legend>
          <ChipGroup v-model="reasonChoice" :options="REASON_OPTIONS" />
        </fieldset>
        <TextArea
          v-model="detail"
          label="補充說明（選填）"
          :maxlength="DETAIL_MAX"
          :rows="3"
        />
        <div class="report__actions">
          <PillButton
            :disabled="!selectedReason"
            :loading="reporting"
            @click="submitReport"
          >
            送出檢舉
          </PillButton>
        </div>
      </div>
    </Modal>
  </div>
</template>

<style scoped>
.user-menu {
  position: relative;
  display: inline-block;
}

.user-menu__list {
  position: absolute;
  right: 0;
  z-index: 10;
  min-width: 160px;
  margin: var(--sp-1) 0 0;
  padding: var(--sp-1);
  list-style: none;
  border: 1px solid var(--line);
  border-radius: var(--r-md);
  background: var(--surface);
  box-shadow: var(--shadow-2);
}

.user-menu__item {
  display: block;
  width: 100%;
  min-height: 44px;
  padding: var(--sp-3) var(--sp-4);
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: var(--fs-btn);
  text-align: left;
  cursor: pointer;
}

.user-menu__item:active {
  background: var(--fill);
}

@media (hover: hover) and (pointer: fine) {
  .user-menu__item:hover {
    background: var(--fill);
  }
}

.report {
  display: grid;
  gap: 20px;
}

.report__field {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.report__label {
  margin-bottom: 8px;
  font-size: var(--fs-small);
  color: var(--muted);
}

.report__actions {
  display: flex;
  justify-content: flex-end;
}
</style>
