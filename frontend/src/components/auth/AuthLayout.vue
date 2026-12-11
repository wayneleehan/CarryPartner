<script setup lang="ts">
// 登入、註冊、忘記密碼佔位頁共用的單欄卡片版面
defineProps<{
  title: string
  eyebrow?: string
  lead?: string
}>()
</script>

<template>
  <section class="auth-page container">
    <div class="auth-card">
      <p v-if="eyebrow" class="auth-eyebrow">{{ eyebrow }}</p>
      <h1 class="auth-title">{{ title }}</h1>
      <p v-if="lead" class="auth-lead">{{ lead }}</p>
      <div class="auth-body">
        <slot />
      </div>
      <div v-if="$slots.footer" class="auth-footer">
        <slot name="footer" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.auth-page {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding-block: var(--sp-4) var(--sp-6);
}

@media (min-width: 768px) {
  .auth-page {
    min-height: calc(100dvh - var(--nav-h) - 40px);
    padding-block: var(--sp-6);
  }
}

.auth-card {
  width: 100%;
  max-width: 440px;
  margin-inline: auto;
  padding: var(--sp-5);
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
}

@media (min-width: 768px) {
  .auth-card {
    padding: var(--sp-7);
  }
}

.auth-eyebrow {
  margin-bottom: var(--sp-2);
  color: var(--muted);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.auth-title {
  font-family: var(--font-serif);
  font-size: var(--fs-h1);
  font-weight: var(--fw-medium);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}

.auth-lead {
  margin-top: var(--sp-2);
  color: var(--muted);
  font-size: var(--fs-body);
  line-height: var(--lh-tight);
}

.auth-body {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  margin-top: var(--sp-5);
}

.auth-footer {
  margin-top: var(--sp-5);
  padding-top: var(--sp-4);
  border-top: 1px solid var(--line);
  font-size: var(--fs-small);
  color: var(--muted);
  text-align: center;
}
</style>
