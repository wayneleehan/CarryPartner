<script setup lang="ts">
import { computed, nextTick, watch } from 'vue'
import type { UserCard } from '@/api/types'
import type { RestoredEvent } from '@/composables/useMatchDeck'
import { dragProgress, useSwipe, type SwipeDir } from '@/composables/useSwipe'
import { assetUrl } from '@/utils/asset'
import MatchCard from './MatchCard.vue'

const props = withDefaults(
  defineProps<{
    /** 剩餘佇列（只渲染前 2 張，第 3 張預載頭像） */
    queue: UserCard[]
    /** 最上層卡片是第幾位（1 起算）與總數，供無障礙名稱 */
    position: number
    total: number
    /** 復原事件：對應卡片會從飛出的那側彈回 */
    restored?: RestoredEvent | null
    /** sheet 開啟或忙碌時停用手勢 */
    disabled?: boolean
  }>(),
  { restored: null, disabled: false },
)

const emit = defineEmits<{
  /** 飛出動畫結束後才發出，由父層更新佇列／呼叫 API */
  commit: [dir: SwipeDir, card: UserCard]
  tap: [card: UserCard]
}>()

type CardInstance = InstanceType<typeof MatchCard>
const instances = new Map<number, CardInstance>()

const visible = computed(() => props.queue.slice(0, 2))
const top = computed(() => visible.value[0] ?? null)

function setInstance(id: number, inst: unknown): void {
  if (inst) instances.set(id, inst as CardInstance)
  else instances.delete(id)
}
function topInstance(): CardInstance | undefined {
  return top.value ? instances.get(top.value.id) : undefined
}
function nextEl(): HTMLElement | null {
  const n = visible.value[1]
  return (n && instances.get(n.id)?.el) || null
}

let busy = false

const swipe = useSwipe({
  target: () => topInstance()?.el ?? null,
  disabled: () => props.disabled || busy,
  onMove(dx, width) {
    const p = dragProgress(dx, width)
    topInstance()?.setProgress(p)
    const el = nextEl()
    if (el) {
      const k = Math.abs(p)
      // 拖動中 1:1 跟手；飛出時（busy）平滑補到全尺寸，避免下一張瞬間跳大
      el.style.transition = busy ? 'transform var(--dur-fly) var(--ease-out)' : 'none'
      el.style.transform = `scale(${0.95 + 0.05 * k}) translateY(${10 * (1 - k)}px)`
    }
  },
  onRelease() {
    topInstance()?.fadeStamps()
    const el = nextEl()
    if (el) {
      el.style.transition = ''
      el.style.transform = ''
    }
  },
  onCommit: (dir) => void commit(dir),
  onTap() {
    if (top.value) emit('tap', top.value)
  },
})

/** 手勢、按鈕、鍵盤、sheet 共用的提交入口 */
async function commit(dir: SwipeDir): Promise<void> {
  const card = top.value
  if (!card || busy || props.disabled) return
  busy = true
  try {
    await swipe.flyOut(dir)
    emit('commit', dir, card)
    await nextTick()
    // 下一張已升級為最上層：清掉拖動期間寫入的 inline 樣式
    for (const inst of instances.values()) {
      const el = inst.el
      if (el) {
        el.style.transition = ''
        el.style.transform = ''
      }
    }
  } finally {
    busy = false
  }
}

watch(
  () => props.restored,
  async (event) => {
    if (!event) return
    await nextTick()
    if (top.value?.id === event.id) swipe.enter(event.dir)
  },
)

// 預載第 3 張頭像（前 2 張已在畫面上）
watch(
  () => props.queue[2]?.avatar_url ?? null,
  (url) => {
    const src = assetUrl(url)
    if (src) new Image().src = src
  },
  { immediate: true },
)

defineExpose({ commit })
</script>

<template>
  <div class="deck" :class="{ 'is-dragging': swipe.dragging.value }">
    <MatchCard
      v-for="(card, i) in visible"
      :key="card.id"
      :ref="(inst) => setInstance(card.id, inst)"
      :card="card"
      :position="position + i"
      :total="total"
      :is-next="i > 0"
      v-bind="i === 0 ? swipe.handlers : {}"
    />
  </div>
</template>

<style scoped>
.deck {
  position: relative;
  width: 100%;
  height: 100%;
  touch-action: none;
}
.deck.is-dragging {
  cursor: grabbing;
}
</style>
