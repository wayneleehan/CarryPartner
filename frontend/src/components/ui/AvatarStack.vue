<script setup lang="ts">
import { computed } from 'vue'
import Avatar from './Avatar.vue'

interface StackUser {
  id: number
  nickname: string
  avatar_url: string | null
}

const props = withDefaults(
  defineProps<{
    users: StackUser[]
    total: number
    max?: number
    size?: number
  }>(),
  { max: 5, size: 24 },
)

const shown = computed(() => props.users.slice(0, props.max))
// 總數大於實際顯示的頭像數時，顯示 +N
const overflow = computed(() => Math.max(0, props.total - shown.value.length))
</script>

<template>
  <ul class="avatar-stack">
    <li v-for="u in shown" :key="u.id" class="stack-item">
      <Avatar :src="u.avatar_url" :name="u.nickname" :size="size" />
    </li>
    <li
      v-if="overflow > 0"
      class="stack-item stack-more"
      :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.35)}px` }"
    >
      +{{ overflow }}
    </li>
  </ul>
</template>

<style scoped>
.avatar-stack {
  display: inline-flex;
  align-items: center;
}

/* 重疊 -8px；以背景色外環區隔（不使用陰影） */
.stack-item {
  display: inline-flex;
  margin-left: -8px;
  box-sizing: content-box;
  border: 2px solid var(--surface);
  border-radius: 50%;
  overflow: hidden;
}

.stack-item:first-child {
  margin-left: 0;
}

.stack-more {
  align-items: center;
  justify-content: center;
  background: var(--fill);
  color: var(--ink-2);
  font-weight: var(--fw-medium);
  line-height: 1;
  white-space: nowrap;
}
</style>
