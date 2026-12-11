<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { addComment, deleteComment, listComments } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { Comment } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TextArea from '@/components/ui/TextArea.vue'
import CommentItem from './CommentItem.vue'

const BODY_MAX = 1000

const props = defineProps<{
  postId: number
  postAuthorId: number
  /** 目前登入者的 id；null 時不顯示留言輸入框 */
  currentUserId: number | null
}>()

const emit = defineEmits<{ count: [total: number] }>()

const toast = useToastStore()

const comments = ref<Comment[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
let loadSeq = 0

const total = computed(() => comments.value.reduce((n, c) => n + 1 + c.replies.length, 0))

function errorText(e: unknown, fallback: string): string {
  return e instanceof ApiError ? e.detail : fallback
}

async function load(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  loadError.value = null
  try {
    const list = await listComments(props.postId)
    if (seq !== loadSeq) return
    comments.value = list
    emit('count', total.value)
  } catch (e) {
    if (seq !== loadSeq) return
    loadError.value = errorText(e, '留言載入失敗')
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

watch(
  () => props.postId,
  () => {
    comments.value = []
    void load()
  },
  { immediate: true },
)

// ----- 送出留言／回覆 -----
const draft = ref('')
const draftError = ref('')
const postingTop = ref(false)

const replyTo = ref<number | null>(null)
const replyDraft = ref('')
const replyError = ref('')
const postingReply = ref(false)

function validate(text: string): string | null {
  const body = text.trim()
  if (!body) return '請輸入留言內容'
  if (body.length > BODY_MAX) return `留言最多 ${BODY_MAX} 字`
  return null
}

/** 把後端回傳的新留言放進本地樹狀結構；回覆一律掛在頂層留言底下。 */
function attach(created: Comment): void {
  if (created.parent_id === null) {
    comments.value.push({ ...created, replies: [] })
    return
  }
  const parent = comments.value.find((c) => c.id === created.parent_id)
  if (parent) {
    parent.replies.push({ ...created, replies: [] })
  } else {
    void load()
  }
}

async function submit(parentId: number | null): Promise<void> {
  const isReply = parentId !== null
  const text = isReply ? replyDraft.value : draft.value
  const problem = validate(text)
  if (isReply) replyError.value = problem ?? ''
  else draftError.value = problem ?? ''
  if (problem) return
  if (isReply ? postingReply.value : postingTop.value) return

  if (isReply) postingReply.value = true
  else postingTop.value = true
  try {
    const created = await addComment(props.postId, { body: text.trim(), parent_id: parentId })
    attach(created)
    if (isReply) {
      replyDraft.value = ''
      replyTo.value = null
    } else {
      draft.value = ''
    }
    emit('count', total.value)
  } catch (e) {
    const message = errorText(e, '留言送出失敗')
    if (isReply) replyError.value = message
    else draftError.value = message
  } finally {
    if (isReply) postingReply.value = false
    else postingTop.value = false
  }
}

function replyInputId(commentId: number): string {
  return `reply-input-${commentId}`
}

async function toggleReply(commentId: number): Promise<void> {
  if (replyTo.value === commentId) {
    replyTo.value = null
    return
  }
  replyTo.value = commentId
  replyDraft.value = ''
  replyError.value = ''
  // 展開後把焦點移到回覆輸入框（等 DOM 更新完成）
  await nextTick()
  document.getElementById(replyInputId(commentId))?.focus()
}

// ----- 刪除 -----
const pendingDelete = ref<Comment | null>(null)

const deleteMessage = computed(() =>
  pendingDelete.value && pendingDelete.value.replies.length > 0
    ? '這則留言的回覆也會一併刪除，無法復原。'
    : '刪除後無法復原。',
)

/** 留言作者或貼文作者可刪除（spec §7.8）。 */
function canDelete(c: Comment): boolean {
  if (props.currentUserId === null) return false
  return c.author.id === props.currentUserId || props.postAuthorId === props.currentUserId
}

function removeLocal(id: number): void {
  const topIndex = comments.value.findIndex((c) => c.id === id)
  if (topIndex >= 0) {
    comments.value.splice(topIndex, 1)
    return
  }
  for (const top of comments.value) {
    const index = top.replies.findIndex((r) => r.id === id)
    if (index >= 0) {
      top.replies.splice(index, 1)
      return
    }
  }
}

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  pendingDelete.value = null
  if (!target) return
  try {
    await deleteComment(target.id)
    removeLocal(target.id)
    emit('count', total.value)
  } catch (e) {
    toast.push({ text: errorText(e, '留言刪除失敗'), kind: 'error' })
  }
}
</script>

<template>
  <section class="comment-thread" aria-labelledby="comment-thread-title">
    <h2 id="comment-thread-title" class="comment-thread__title">
      留言 <span class="comment-thread__count">{{ total }}</span>
    </h2>

    <form
      v-if="currentUserId !== null"
      class="comment-thread__composer"
      @submit.prevent="submit(null)"
    >
      <TextArea
        v-model="draft"
        label="留言內容"
        :rows="3"
        :maxlength="BODY_MAX"
        :error="draftError"
      />
      <div class="comment-thread__actions">
        <PillButton type="submit" variant="solid" size="sm" :loading="postingTop">
          送出留言
        </PillButton>
      </div>
    </form>

    <div v-if="loading" class="comment-thread__skeleton" aria-busy="true">
      <Skeleton v-for="n in 3" :key="n" shape="line" />
    </div>

    <div v-else-if="loadError" class="comment-thread__error" role="alert">
      <p>{{ loadError }}</p>
      <PillButton size="sm" @click="load()">重新載入留言</PillButton>
    </div>

    <EmptyState
      v-else-if="comments.length === 0"
      title="還沒有留言"
      text="來說第一句話吧。"
    />

    <ul v-else class="comment-thread__list">
      <li v-for="c in comments" :key="c.id" class="comment-thread__top">
        <CommentItem
          :comment="c"
          :can-reply="currentUserId !== null"
          :can-delete="canDelete(c)"
          :reply-open="replyTo === c.id"
          @reply="toggleReply(c.id)"
          @delete="pendingDelete = c"
        >
          <ul v-if="c.replies.length > 0" class="comment-thread__replies">
            <li v-for="r in c.replies" :key="r.id">
              <CommentItem
                :comment="r"
                is-reply
                :can-delete="canDelete(r)"
                @delete="pendingDelete = r"
              />
            </li>
          </ul>

          <form
            v-if="replyTo === c.id"
            class="comment-thread__reply-form"
            @submit.prevent="submit(c.id)"
          >
            <TextArea
              :id="replyInputId(c.id)"
              v-model="replyDraft"
              :label="`回覆 ${c.author.nickname}`"
              :rows="2"
              :maxlength="BODY_MAX"
              :error="replyError"
            />
            <div class="comment-thread__actions">
              <PillButton variant="ghost" size="sm" @click="replyTo = null">取消</PillButton>
              <PillButton type="submit" variant="solid" size="sm" :loading="postingReply">
                送出回覆
              </PillButton>
            </div>
          </form>
        </CommentItem>
      </li>
    </ul>

    <ConfirmDialog
      :open="pendingDelete !== null"
      title="刪除留言"
      :message="deleteMessage"
      confirm-text="刪除"
      danger
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </section>
</template>

<style scoped>
.comment-thread {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  min-width: 0;
}

.comment-thread__title {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: var(--fw-semibold);
  color: var(--ink);
}

.comment-thread__count {
  color: var(--muted);
  font-weight: var(--fw-regular);
}

.comment-thread__composer,
.comment-thread__reply-form {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.comment-thread__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--sp-2);
}

.comment-thread__skeleton {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.comment-thread__error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  color: var(--danger);
}

.comment-thread__error p {
  margin: 0;
}

.comment-thread__list,
.comment-thread__replies {
  list-style: none;
  margin: 0;
  padding: 0;
}

/* 氣泡之間靠間距分隔，不再畫分隔線 */
.comment-thread__list {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.comment-thread__replies {
  margin-top: var(--sp-2);
  padding-left: var(--sp-4);
}

.comment-thread__replies > li + li {
  margin-top: 12px;
}

.comment-thread__reply-form {
  margin-top: var(--sp-3);
  padding-left: var(--sp-4);
}
</style>
