<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import { ApiError } from '@/api/errors'
import { apiMode, isMockMode } from '@/api/mode'
// 唯一允許 import mock 模組的元件（spec §12.9.1）：只為了 demo 模式的「重設 demo 資料」。
import { resetMockDb } from '@/api/mock/db'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'
import PushToggle from '@/components/me/PushToggle.vue'
import BlockList from '@/components/me/BlockList.vue'
import ChangePasswordForm from '@/components/me/ChangePasswordForm.vue'
import SubPageBar from '@/components/me/SubPageBar.vue'

const auth = useAuthStore()
const showDemoReset = isMockMode()
// supabase 模式用 Google 登入，沒有站內密碼可改
const showChangePassword = apiMode() !== 'supabase'

const toast = useToastStore()
const deleteOpen = ref(false)
const confirmText = ref('')
const deleting = ref(false)
const deleteError = ref('')
const canDelete = computed(() => !!auth.me && confirmText.value === auth.me.username && !deleting.value)

function openDelete(): void {
  confirmText.value = ''
  deleteError.value = ''
  deleteOpen.value = true
}

function closeDelete(): void {
  if (!deleting.value) deleteOpen.value = false
}

async function onDeleteAccount(): Promise<void> {
  if (!canDelete.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    await auth.deleteAccount(confirmText.value)
    deleteOpen.value = false
    toast.push({ text: '帳號已刪除', kind: 'success' })
  } catch (e) {
    deleteError.value = e instanceof ApiError ? e.detail : '發生錯誤，請稍後再試'
  } finally {
    deleting.value = false
  }
}

function onLogout(): void {
  void auth.logout()
}

function onResetDemo(): void {
  resetMockDb()
  location.reload()
}
</script>

<template>
  <section class="settings container">
    <header class="settings-head">
      <SubPageBar title="設定" />
      <p v-if="auth.me" class="settings-account">
        @{{ auth.me.username }}・{{ auth.me.email }}
      </p>
    </header>

    <section v-if="showChangePassword" class="settings-section">
      <h2 class="h3 settings-heading">修改密碼</h2>
      <ChangePasswordForm />
    </section>

    <section class="settings-section">
      <h2 class="h3 settings-heading">通知</h2>
      <PushToggle />
    </section>

    <section class="settings-section">
      <h2 class="h3 settings-heading">封鎖名單</h2>
      <BlockList />
    </section>

    <section v-if="auth.me?.is_admin" class="settings-section">
      <h2 class="h3 settings-heading">管理</h2>
      <div>
        <PillButton to="/admin/reports" variant="outline">檢舉管理</PillButton>
      </div>
    </section>

    <section class="settings-section">
      <h2 class="h3 settings-heading">帳號</h2>
      <div>
        <PillButton variant="outline" @click="onLogout">登出</PillButton>
      </div>
    </section>

    <section class="settings-section settings-danger">
      <h2 class="h3 settings-heading settings-heading--danger">刪除帳號</h2>
      <p class="settings-note">
        永久刪除你的帳號與所有資料：個人檔案、標籤、貼文與留言、邀請與訊息、活動報名與你上傳的圖片。
        你建立的社群若還有其他成員，會轉交給最早加入的管理員（或成員）；沒有其他成員的社群會一併刪除。此操作無法復原。
      </p>
      <div>
        <PillButton variant="danger" @click="openDelete">刪除帳號</PillButton>
      </div>
    </section>

    <Modal :open="deleteOpen" title="永久刪除帳號？" dialog-role="alertdialog" @close="closeDelete">
      <form class="delete-form" @submit.prevent="onDeleteAccount">
        <p class="settings-note">
          此操作無法復原。請輸入你的使用者名稱
          <strong class="delete-username">{{ auth.me?.username }}</strong> 以確認。
        </p>
        <TextField
          id="delete-confirm"
          v-model="confirmText"
          label="使用者名稱"
          name="confirm"
          autocomplete="off"
          :error="deleteError"
          :disabled="deleting"
        />
        <div class="delete-actions">
          <PillButton variant="outline" data-autofocus :disabled="deleting" @click="closeDelete">取消</PillButton>
          <PillButton type="submit" variant="danger" :loading="deleting" :disabled="!canDelete">永久刪除</PillButton>
        </div>
      </form>
    </Modal>

    <section v-if="showDemoReset" class="settings-section">
      <h2 class="h3 settings-heading">Demo 資料</h2>
      <p class="settings-note">Demo 模式：資料只存在這個瀏覽器。重設後會回到初始的示範資料並重新載入頁面。</p>
      <div>
        <PillButton variant="danger" @click="onResetDemo">重設 demo 資料</PillButton>
      </div>
    </section>
  </section>
</template>

<style scoped>
.settings {
  display: grid;
  gap: var(--sp-4);
  align-content: start;
  max-width: 720px;
  padding-top: var(--sp-4);
  padding-bottom: var(--section-y);
}

.settings-head {
  display: grid;
  gap: var(--sp-2);
}

.settings-account {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
  overflow-wrap: anywhere;
}

.settings-section {
  display: grid;
  gap: var(--sp-4);
  padding: var(--sp-4);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

.settings-heading {
  margin: 0;
  color: var(--ink);
}

.settings-heading--danger {
  color: var(--danger);
}

.delete-form {
  display: grid;
  gap: var(--sp-4);
}

.delete-username {
  color: var(--ink);
  overflow-wrap: anywhere;
}

.delete-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-2);
}

.settings-note {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}
</style>
