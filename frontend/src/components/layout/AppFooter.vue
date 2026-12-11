<script setup lang="ts">
import { isMockMode } from '@/api/mode'

// 僅 Landing／auth 等 guest 頁顯示（由 App.vue 控制）；極簡一行。
const showDemoNotice = isMockMode()
</script>

<template>
  <footer class="app-footer">
    <p class="app-footer__line">
      <span>嘎哩伴讀・一起學，比較不孤單。</span>
      <span v-if="showDemoNotice" class="app-footer__demo">Demo 模式：資料只存在這個瀏覽器</span>
    </p>
  </footer>
</template>

<style scoped>
.app-footer {
  padding: var(--sp-5) var(--page-x) calc(var(--sp-5) + env(safe-area-inset-bottom, 0px));
}

.app-footer__line {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--sp-1) var(--sp-4);
  margin: 0;
  font-size: var(--fs-xs);
  color: var(--muted);
  text-align: center;
}
</style>
