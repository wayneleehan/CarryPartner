<script setup lang="ts">
import Emoji from '@/components/ui/Emoji.vue'
import PillButton from '@/components/ui/PillButton.vue'

// public/ 圖片需跟隨部署 base path（GitHub Pages 為 /CarryPartner/）
const demoCover = `${import.meta.env.BASE_URL}demo/cover-01.jpg`
</script>

<template>
  <div class="landing">
    <section class="hero container">
      <div class="hero-copy">
        <h1 class="hero-title">找到一起學的人。</h1>
        <p class="hero-sub">
          嘎哩伴讀幫你找到同校、同課、同目標的學伴。課程、語言、技能、興趣與專案合作，一起學，比較不孤單。
        </p>
        <div class="hero-actions">
          <PillButton to="/register" variant="solid" size="lg">註冊</PillButton>
          <PillButton to="/login" size="lg">登入</PillButton>
        </div>
      </div>

      <div class="hero-media" aria-hidden="true">
        <span class="blob blob--mint"><Emoji name="creative" :size="28" /></span>
        <img
          class="hero-image"
          :src="demoCover"
          alt=""
          width="600"
          height="750"
          decoding="async"
        />
        <span class="blob blob--sand"><Emoji name="course" :size="28" /></span>
        <span class="blob blob--mint blob--sm"><Emoji name="mutual" :size="22" /></span>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 一屏：手機單欄、主圖以 dvh 限高；桌機 45／55 兩欄、垂直置中 */
.landing {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: calc(100dvh - var(--topbar-h));
}

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--sp-6);
  align-items: center;
  padding-block: var(--sp-4) var(--sp-6);
}

@media (min-width: 768px) {
  .landing {
    min-height: calc(100dvh - var(--nav-h) - 40px);
  }

  .hero {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: clamp(32px, 5vw, 72px);
  }
}

.hero-title {
  font-family: var(--font-serif);
  font-size: var(--fs-display);
  font-weight: var(--fw-medium);
  line-height: var(--lh-display);
  letter-spacing: var(--ls-heading);
  color: var(--ink);
}

.hero-sub {
  margin-top: var(--sp-4);
  max-width: 30em;
  color: var(--ink-2);
  font-size: var(--fs-lead);
  line-height: var(--lh-body);
}

.hero-actions {
  display: flex;
  gap: var(--sp-3);
  margin-top: var(--sp-6);
}

.hero-actions > :deep(*) {
  flex: 1 1 0;
}

@media (min-width: 768px) {
  .hero-actions > :deep(*) {
    flex: 0 0 auto;
  }
}

/* 4:5 主圖：手機 ≤ 320 寬（以 dvh 限高保證一屏）、桌機 ≤ 440 */
.hero-media {
  position: relative;
  justify-self: center;
  height: min(36dvh, 400px);
  aspect-ratio: 4 / 5;
  max-width: 100%;
}

@media (min-width: 768px) {
  .hero-media {
    height: min(60dvh, 550px);
  }
}

.hero-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: var(--r-xl);
  box-shadow: var(--shadow-2);
}

/* 無插圖可用：emoji 放在柔和圓形底上，疊在照片邊角 */
.blob {
  position: absolute;
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: var(--r-pill);
  box-shadow: var(--shadow-2);
}

.blob--mint {
  top: 8%;
  left: -8px;
  background: var(--mint-1);
  border: 1px solid var(--accent-line);
}

.blob--sand {
  right: -8px;
  bottom: 14%;
  background: var(--sand-1);
}

.blob--sm {
  left: 10%;
  bottom: -14px;
  width: 52px;
  height: 52px;
  background: var(--surface);
}

@media (max-width: 767px) {
  .blob {
    width: 52px;
    height: 52px;
  }

  .blob--sm {
    width: 44px;
    height: 44px;
  }

  .blob--mint {
    left: 4px;
  }

  .blob--sand {
    right: 4px;
  }
}
</style>
