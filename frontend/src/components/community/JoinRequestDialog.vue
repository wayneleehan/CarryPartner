<script setup lang="ts">
import { ref, watch } from 'vue'
import Modal from '@/components/ui/Modal.vue'
import PillButton from '@/components/ui/PillButton.vue'
import TextArea from '@/components/ui/TextArea.vue'

const props = defineProps<{
  open: boolean
  communityName: string
  busy: boolean
}>()

const emit = defineEmits<{
  submit: [message: string]
  close: []
}>()

const message = ref('')

// 每次開啟都從空白開始
watch(
  () => props.open,
  (open) => {
    if (open) message.value = ''
  },
)

function onSubmit(): void {
  emit('submit', message.value.trim())
}
</script>

<template>
  <Modal :open="open" title="申請加入" @close="emit('close')">
    <div class="jrd">
      <p class="jrd-text">
        「{{ communityName }}」是私密社群，送出申請後需等待管理員審核。
      </p>
      <TextArea
        v-model="message"
        label="申請訊息（選填）"
        hint="簡單說明你想加入的原因，管理員審核時會看到。"
        :maxlength="200"
        :rows="4"
        name="message"
      />
    </div>
    <template #footer>
      <PillButton variant="outline" size="sm" :disabled="busy" @click="emit('close')">
        取消
      </PillButton>
      <PillButton variant="solid" size="sm" :loading="busy" @click="onSubmit">
        送出申請
      </PillButton>
    </template>
  </Modal>
</template>

<style scoped>
.jrd {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.jrd-text {
  color: var(--ink);
  line-height: var(--lh-body);
}
</style>
