<script setup lang="ts">
import Modal from './Modal.vue'
import PillButton from './PillButton.vue'

withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmText?: string
    cancelText?: string
    danger?: boolean
  }>(),
  { confirmText: '確定', cancelText: '取消', danger: false },
)

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()
</script>

<template>
  <Modal
    :open="open"
    :title="title"
    :dialog-role="danger ? 'alertdialog' : 'dialog'"
    @close="emit('cancel')"
  >
    <p class="confirm__message">{{ message }}</p>
    <template #footer>
      <!-- 取消鈕預設取得焦點，避免誤按危險操作 -->
      <PillButton variant="outline" data-autofocus @click="emit('cancel')">
        {{ cancelText }}
      </PillButton>
      <PillButton :variant="danger ? 'danger' : 'solid'" @click="emit('confirm')">
        {{ confirmText }}
      </PillButton>
    </template>
  </Modal>
</template>

<style scoped>
.confirm__message {
  color: var(--ink);
  white-space: pre-line;
}
</style>
