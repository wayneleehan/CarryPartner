<script setup lang="ts">
import type { UserCard } from '@/api/types'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import PillButton from '@/components/ui/PillButton.vue'
import MatchDetailBody from './MatchDetailBody.vue'

defineProps<{
  open: boolean
  card: UserCard | null
}>()
const emit = defineEmits<{ close: []; skip: []; invite: [] }>()
</script>

<template>
  <BottomSheet :open="open && card !== null" :label="card ? `${card.nickname} 的詳細資料` : '詳細資料'" @close="emit('close')">
    <div v-if="card" class="detail-sheet">
      <MatchDetailBody :card="card" />
      <footer class="detail__foot">
        <PillButton variant="outline" @click="emit('skip')">略過</PillButton>
        <PillButton variant="solid" @click="emit('invite')">送出交流邀請</PillButton>
      </footer>
    </div>
  </BottomSheet>
</template>

<style scoped>
.detail-sheet {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}
.detail__foot {
  position: sticky;
  bottom: 0;
  display: flex;
  gap: var(--sp-3);
  padding: var(--sp-3) 0;
  background: var(--surface);
}
.detail__foot > * {
  flex: 1 1 0;
}
</style>
