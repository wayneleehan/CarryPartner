<script setup lang="ts">
import { ref } from 'vue'
import Emoji from '@/components/ui/Emoji.vue'

// 用法：放在 position:relative 的 ♥ 鈕容器內（會置中填滿父層），
// 成功時呼叫 burstRef.value?.burst(buttonEl?)。reduced-motion 或不支援 WAAPI 時不動作。
const PARTICLES = 6
const root = ref<HTMLElement | null>(null)
const particles = ref<HTMLElement[]>([])

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

function burst(button?: HTMLElement | null): void {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const easeOut = cssVar('--ease-out', 'cubic-bezier(0.23, 1, 0.32, 1)')
  const easeSpring = cssVar('--ease-spring', 'cubic-bezier(0.34, 1.56, 0.64, 1)')

  button?.animate?.(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.15)', offset: 0.4 }, { transform: 'scale(1)' }],
    { duration: 320, easing: easeSpring },
  )

  particles.value.forEach((el, i) => {
    if (!el?.animate) return
    const angle = (i * 360) / PARTICLES - 90
    const dist = 36 + ((i * 7) % 3) * 10 // 36–56px
    const dx = Math.cos((angle * Math.PI) / 180) * dist
    const dy = Math.sin((angle * Math.PI) / 180) * dist
    el.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1)`, opacity: 0 },
      ],
      { duration: 450, easing: easeOut },
    )
  })
}

defineExpose({ burst })
</script>

<template>
  <span ref="root" class="heart-burst" aria-hidden="true">
    <span v-for="i in PARTICLES" :key="i" :ref="(el) => { if (el) particles[i - 1] = el as HTMLElement }" class="heart-burst__p">
      <Emoji name="invite-sent" :size="20" />
    </span>
  </span>
</template>

<style scoped>
.heart-burst {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: visible;
}
.heart-burst__p {
  position: absolute;
  left: 50%;
  top: 50%;
  opacity: 0;
  transform: translate(-50%, -50%);
  will-change: transform, opacity;
  line-height: 0;
}
</style>
