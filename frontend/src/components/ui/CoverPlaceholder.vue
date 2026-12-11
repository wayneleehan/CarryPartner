<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  text: string
  seed: string
}>()

const TONES = ['mint', 'sand', 'fill'] as const

function hashSeed(seed: string): number {
  let hash = 0
  for (const ch of seed) {
    hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  }
  return hash
}

const tone = computed(() => TONES[hashSeed(props.seed) % TONES.length])

// 短文字整段顯示；較長的標題只取首字（超大粗體）
const label = computed(() => {
  const trimmed = props.text.trim()
  const chars = Array.from(trimmed)
  return chars.length > 6 ? (chars[0] ?? '') : trimmed
})
</script>

<template>
  <span class="cover" :class="`cover--${tone}`" role="img" :aria-label="text || undefined">
    <span class="cover-text">{{ label }}</span>
  </span>
</template>

<style scoped>
.cover {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 12px;
  overflow: hidden;
  text-align: center;
  color: var(--ink);
}

.cover--mint {
  background: var(--mint-1);
}

.cover--sand {
  background: var(--sand-1);
}

.cover--fill {
  background: var(--fill-strong);
}

.cover-text {
  font-family: var(--font-serif);
  font-size: clamp(28px, 5vw, 56px);
  font-weight: var(--fw-medium);
  line-height: 1.1;
  letter-spacing: var(--ls-heading);
  overflow-wrap: anywhere;
}
</style>
