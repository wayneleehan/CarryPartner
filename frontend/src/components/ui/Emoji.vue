<script setup lang="ts">
import { computed } from 'vue'
import { resolveEmoji, type EmojiName } from './emoji'

// 裝飾性 emoji：永遠 aria-hidden；未知名稱渲染為同尺寸空位，不拋錯。
const props = withDefaults(defineProps<{ name: EmojiName; size?: number }>(), { size: 24 })
const icon = computed(() => resolveEmoji(props.name))
const px = computed(() => `${props.size}px`)
</script>

<template>
  <component
    :is="icon"
    v-if="icon"
    class="emoji"
    :width="px"
    :height="px"
    aria-hidden="true"
    focusable="false"
  />
  <span v-else class="emoji" :style="{ width: px, height: px }" aria-hidden="true" />
</template>

<style scoped>
.emoji {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
