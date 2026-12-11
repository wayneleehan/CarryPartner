<script setup lang="ts">
// 佔位頁（spec §6.5）：忘記密碼流程 v1 不實作。只有說明文字與回登入按鈕，沒有任何表單。
import { useRouter } from 'vue-router'
import { apiMode } from '@/api/mode'
import AuthLayout from '@/components/auth/AuthLayout.vue'
import PillButton from '@/components/ui/PillButton.vue'

if (apiMode() === 'supabase') void useRouter().replace('/login')
</script>

<template>
  <AuthLayout title="忘記密碼">
    <p class="placeholder-text">此功能尚未開放，請登入後於設定頁修改密碼</p>
    <PillButton to="/login" size="lg" class="back">回到登入</PillButton>
  </AuthLayout>
</template>

<style scoped>
.placeholder-text {
  color: var(--ink-2);
  line-height: var(--lh-body);
}

.back {
  width: 100%;
}
</style>
