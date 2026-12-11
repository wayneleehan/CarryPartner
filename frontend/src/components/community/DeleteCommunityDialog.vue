<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextField from '@/components/ui/TextField.vue'

// 刪除社群需輸入社群名稱確認（spec §4.3 刪除社群，ConfirmDialog 的加強版）。
const props = defineProps<{
  open: boolean
  communityName: string
  busy: boolean
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const typed = ref('')

watch(
  () => props.open,
  (open) => {
    if (open) typed.value = ''
  },
)

const matches = computed(() => typed.value.trim() === props.communityName)
</script>

<template>
  <Modal :open="open" title="刪除社群" dialog-role="alertdialog" @close="emit('cancel')">
    <div class="dcd">
      <p class="dcd-text">
        刪除後，成員、公告、訊息、目標與活動都會一併刪除，且無法復原。
        若要繼續，請輸入社群名稱「{{ communityName }}」。
      </p>
      <TextField
        v-model="typed"
        label="社群名稱"
        :placeholder="communityName"
        autocomplete="off"
        name="confirm-name"
      />
    </div>
    <template #footer>
      <PillButton variant="outline" size="sm" :disabled="busy" @click="emit('cancel')">
        取消
      </PillButton>
      <PillButton
        variant="outline"
        size="sm"
        class="dcd-confirm"
        :disabled="!matches || busy"
        :loading="busy"
        @click="emit('confirm')"
      >
        刪除社群
      </PillButton>
    </template>
  </Modal>
</template>

<style scoped>
.dcd {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.dcd-text {
  color: var(--ink);
  line-height: var(--lh-body);
}

.dcd-confirm {
  border-color: var(--danger);
  color: var(--danger);
}

@media (hover: hover) {
  .dcd-confirm:hover:not(:disabled) {
    background: var(--danger);
    color: var(--surface);
  }
}
</style>
