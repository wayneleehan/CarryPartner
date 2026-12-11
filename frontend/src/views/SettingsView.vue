<script setup lang="ts">
import { useAuthStore } from '@/stores/auth'
import { apiMode, isMockMode } from '@/api/mode'
// 唯一允許 import mock 模組的元件（spec §12.9.1）：只為了 demo 模式的「重設 demo 資料」。
import { resetMockDb } from '@/api/mock/db'
import PillButton from '@/components/ui/PillButton.vue'
import BlockList from '@/components/me/BlockList.vue'
import ChangePasswordForm from '@/components/me/ChangePasswordForm.vue'
import SubPageBar from '@/components/me/SubPageBar.vue'

const auth = useAuthStore()
const showDemoReset = isMockMode()
// supabase 模式用 Google 登入，沒有站內密碼可改
const showChangePassword = apiMode() !== 'supabase'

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
      <h2 class="h3 settings-heading">封鎖名單</h2>
      <BlockList />
    </section>

    <section class="settings-section">
      <h2 class="h3 settings-heading">帳號</h2>
      <div>
        <PillButton variant="outline" @click="onLogout">登出</PillButton>
      </div>
    </section>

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

.settings-note {
  margin: 0;
  color: var(--muted);
  font-size: var(--fs-small);
}
</style>
