<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { sendInvitation } from '@/api/invitations'
import { ApiError } from '@/api/errors'
import type { Invitation, InvitationPurpose, UserSummary } from '@/api/types'
import { PURPOSE_LABELS } from '@/constants'
import Avatar from '@/components/ui/Avatar.vue'
import Modal from '@/components/ui/Modal.vue'
import ChipGroup from '@/components/ui/ChipGroup.vue'
import TextArea from '@/components/ui/TextArea.vue'
import PillButton from '@/components/ui/PillButton.vue'

const MESSAGE_MAX = 500
const DEFAULT_MESSAGE = '嗨，我在嘎哩伴讀看到你，想和你交流看看！'

const ERROR_TEXT: Partial<Record<string, string>> = {
  cannot_invite_self: '不能邀請自己',
  user_not_found: '找不到這位使用者',
  blocked: '目前無法邀請這位使用者',
  already_connected: '你們已經建立連結了',
  invitation_pending: '你已經邀請過對方，請等待回覆',
  post_not_found: '找不到這篇貼文',
}

const props = withDefaults(
  defineProps<{
    open: boolean
    receiver: UserSummary
    postId?: number | null
  }>(),
  { postId: null },
)

const emit = defineEmits<{
  close: []
  sent: [invitation: Invitation]
  reversePending: []
}>()

const PURPOSE_OPTIONS = (Object.keys(PURPOSE_LABELS) as InvitationPurpose[]).map((value) => ({
  value,
  label: PURPOSE_LABELS[value],
}))

// ChipGroup 為單選時以陣列表示，取第一個即為選取的目的
const purpose = ref<string[]>([])
const message = ref(DEFAULT_MESSAGE)
const submitting = ref(false)
const error = ref<{ text: string; reverse: boolean } | null>(null)

const selectedPurpose = computed(() => purpose.value[0] as InvitationPurpose | undefined)

function reset(): void {
  purpose.value = []
  message.value = DEFAULT_MESSAGE
  submitting.value = false
  error.value = null
}

watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
)

function toErrorView(e: unknown): { text: string; reverse: boolean } {
  if (e instanceof ApiError) {
    if (e.code === 'reverse_invitation_pending') return { text: '對方已經邀請你', reverse: true }
    return { text: ERROR_TEXT[e.code] ?? e.detail, reverse: false }
  }
  return { text: '送出失敗，請稍後再試', reverse: false }
}

async function submit(): Promise<void> {
  const chosen = selectedPurpose.value
  if (!chosen || submitting.value) return
  submitting.value = true
  error.value = null
  try {
    const invitation = await sendInvitation({
      receiver_id: props.receiver.id,
      purpose: chosen,
      message: message.value,
      post_id: props.postId ?? null,
    })
    emit('sent', invitation)
  } catch (e) {
    error.value = toErrorView(e)
    if (e instanceof ApiError && e.code === 'reverse_invitation_pending') {
      emit('reversePending')
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <Modal :open="open" title="發送交流邀請" @close="emit('close')">
    <form class="invite" @submit.prevent="submit">
      <div class="invite__to">
        <Avatar :src="receiver.avatar_url" :name="receiver.nickname" :size="40" />
        <p class="invite__to-text">
          寄給 <strong>{{ receiver.nickname }}</strong>
        </p>
      </div>

      <fieldset class="invite__field">
        <legend class="invite__label">交流目的<span aria-hidden="true"> *</span></legend>
        <ChipGroup v-model="purpose" :options="PURPOSE_OPTIONS" />
      </fieldset>

      <TextArea v-model="message" label="邀請訊息" :maxlength="MESSAGE_MAX" :rows="4" />

      <p v-if="error" class="invite__error" role="alert">
        {{ error.text }}
        <RouterLink
          v-if="error.reverse"
          to="/connections?tab=received"
          class="invite__link"
          @click="emit('close')"
        >
          前往回覆邀請
        </RouterLink>
      </p>

      <div class="invite__actions">
        <PillButton variant="solid" type="submit" :disabled="!selectedPurpose" :loading="submitting">
          送出邀請
        </PillButton>
      </div>
    </form>
  </Modal>
</template>

<style scoped>
/* 手機為貼底 sheet、桌機置中（由 Modal 負責）；本檔只管內容 */
.invite {
  display: grid;
  gap: var(--sp-5);
}

.invite__to {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  min-width: 0;
}

.invite__to-text {
  margin: 0;
  overflow: hidden;
  color: var(--ink-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.invite__to-text strong {
  color: var(--ink);
  font-weight: var(--fw-medium);
}

.invite__field {
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.invite__label {
  margin-bottom: var(--sp-2);
  padding: 0;
  color: var(--ink-2);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
}

.invite__error {
  margin: 0;
  color: var(--danger);
  font-size: var(--fs-small);
}

.invite__link {
  margin-left: var(--sp-2);
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 4px;
}

.invite__actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 767px) {
  .invite__actions > * {
    flex: 1;
  }
}
</style>
