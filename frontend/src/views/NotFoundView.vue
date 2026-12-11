<script setup lang="ts">
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'
</script>

<template>
  <section class="not-found container">
    <span class="not-found-blob" aria-hidden="true"><Emoji name="no-results" :size="56" /></span>
    <h1 class="not-found-title">找不到這個頁面</h1>
    <p class="not-found-text">網址可能打錯了，或頁面已經移動。</p>
    <PillButton to="/" variant="solid" size="lg">回到首頁</PillButton>
  </section>
</template>

<style scoped>
.not-found {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-4);
  padding-block: var(--sp-9);
  text-align: center;
}

.not-found-blob {
  display: grid;
  place-items: center;
  width: 112px;
  height: 112px;
  border-radius: var(--r-pill);
  background: var(--mint-1);
}

.not-found-title {
  font-family: var(--font-serif);
  font-size: var(--fs-h1);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}

.not-found-text {
  color: var(--muted);
  font-size: var(--fs-body);
}
</style>
