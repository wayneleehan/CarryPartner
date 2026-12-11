<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    src: string | null
    name: string
    size?: number
    grayscale?: boolean
  }>(),
  { size: 40, grayscale: false },
)

// 與 spec §7.13 的 assetUrl 規則等價（F04 不 import F03 的 utils/asset，故私有實作）
const PASSTHROUGH = /^(https?:\/\/|data:|blob:|\/demo\/)/

function resolveSrc(src: string | null): string | null {
  if (!src) return null
  // public/ 底下的 demo 圖要跟著部署的 base path（例如 GitHub Pages 的 /CarryPartner/）
  if (src.startsWith('/demo/')) return `${import.meta.env.BASE_URL}${src.slice(1)}`
  if (PASSTHROUGH.test(src)) return src
  return `${import.meta.env.VITE_API_BASE_URL ?? ''}${src}`
}

function toneIndex(name: string): number {
  let hash = 0
  for (const ch of name) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  }
  return hash % 3
}

const failed = ref(false)
watch(
  () => props.src,
  () => {
    failed.value = false
  },
)

const resolved = computed(() => (failed.value ? null : resolveSrc(props.src)))
const initial = computed(() => Array.from(props.name.trim())[0]?.toUpperCase() ?? '?')
const tone = computed(() => toneIndex(props.name))
const fontSize = computed(() => `${Math.round(props.size * 0.42)}px`)
</script>

<template>
  <span
    class="avatar"
    role="img"
    :aria-label="name"
    :class="[`tone-${tone}`, { 'is-grayscale': grayscale, 'is-hero': size >= 112 }]"
    :style="{ width: `${size}px`, height: `${size}px`, fontSize }"
  >
    <img
      v-if="resolved"
      :src="resolved"
      alt=""
      class="avatar-img"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    />
    <span v-else class="avatar-initial" aria-hidden="true">{{ initial }}</span>
  </span>
</template>

<style scoped>
/* 頭像一律圓形：xs 24 / sm 32 / md 40 / lg 56 / xl 72 / hero 112 */
.avatar {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 50%;
  font-weight: var(--fw-semibold);
  line-height: 1;
  user-select: none;
  -webkit-user-select: none;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* hero：柔環 */
.is-hero {
  box-shadow:
    0 0 0 4px var(--bg),
    0 0 0 5px var(--line);
}

/* 無圖：薄荷／沙黃／淡米底色依 name hash 選一種，字一律 ink */
.tone-0 {
  background: var(--mint-1);
  color: var(--ink);
}

.tone-1 {
  background: var(--sand-1);
  color: var(--ink);
}

.tone-2 {
  background: var(--fill-strong);
  color: var(--ink);
}

.is-grayscale {
  filter: grayscale(1);
}
</style>
