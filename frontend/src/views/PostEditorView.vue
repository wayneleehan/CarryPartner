<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'
import { createPost, getPost, updatePost, updatePostStatus } from '@/api/posts'
import { ApiError } from '@/api/errors'
import type { PostCategory, PostDetail } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import PostEditorForm from '@/components/post-editor/PostEditorForm.vue'
import {
  buildPostPayload,
  createEmptyForm,
  formFromPost,
  isPostCategory,
  POST_FIELD_ORDER,
  snapshotPostForm,
  validatePostForm,
  withCategory,
  type PostFieldKey,
  type PostFormErrors,
  type PostFormState,
} from '@/components/post-editor/formModel'

// 後端 422 特定 code → 欄位（spec §7.8）
const CODE_FIELD: Record<string, PostFieldKey> = {
  invalid_subcategory: 'subcategory',
  headcount_not_allowed: 'headcount',
  invalid_tag_category: 'tags',
}

const FIELD_LABEL: Record<PostFieldKey, string> = {
  category: '分類',
  subcategory: '子分類',
  title: '標題',
  body: '內容',
  need_type: '需求類型',
  mode: '交流方式',
  time_slots: '可配合時段',
  headcount: '人數需求',
  recruit_status: '招募狀態',
  tags: '標籤',
  image_url: '圖片',
}

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const isEdit = computed(() => route.name === 'post-edit')

const loading = ref(false)
const loadError = ref('')
const ready = ref(false)
const submitting = ref(false)
const original = ref<PostDetail | null>(null)
const form = ref<PostFormState>(createEmptyForm())
const baseline = ref('')
const errors = ref<PostFormErrors>({})
const formRef = ref<HTMLFormElement | null>(null)

const dirty = computed(() => ready.value && snapshotPostForm(form.value) !== baseline.value)

function patchForm(patch: Partial<PostFormState>): void {
  form.value = { ...form.value, ...patch }
}

function pickCategory(next: PostCategory): void {
  form.value = withCategory(form.value, next)
}

function queryCategory(): PostFormState['category'] {
  const raw = route.query.category
  return isPostCategory(raw) ? raw : null
}

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.detail : '載入失敗，請稍後再試'
}

async function load(): Promise<void> {
  ready.value = false
  loadError.value = ''
  original.value = null

  if (!isEdit.value) {
    form.value = createEmptyForm(queryCategory())
    baseline.value = snapshotPostForm(form.value)
    errors.value = {}
    ready.value = true
    return
  }

  const id = Number(route.params.id)
  loading.value = true
  try {
    if (!auth.me) await auth.loadMe()
    const post = await getPost(id)
    if (auth.me?.id !== post.author.id) {
      toast.push({ text: '只有作者可以編輯這則貼文', kind: 'error' })
      await router.replace({ name: 'post-detail', params: { id } })
      return
    }
    original.value = post
    form.value = formFromPost(post)
    baseline.value = snapshotPostForm(form.value)
    errors.value = {}
    ready.value = true
  } catch (err) {
    loadError.value = errorText(err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})

// 離開編輯頁的轉場期間 route 已是別頁；非編輯路由時不重設表單，避免離開中的頁面閃成空白表單
watch(
  () => [route.name, route.params.id],
  () => {
    if (route.name !== 'post-new' && route.name !== 'post-edit') return
    void load()
  },
)

// 未儲存離開：vue-router 守衛先擋下，對話框確認後再以 allowNext 放行
const leaveOpen = ref(false)
let pendingTo: RouteLocationNormalized | null = null
let allowNext = false

function guardLeave(to: RouteLocationNormalized): boolean {
  if (allowNext || !dirty.value) return true
  pendingTo = to
  leaveOpen.value = true
  return false
}

onBeforeRouteLeave((to) => guardLeave(to))
onBeforeRouteUpdate((to) => guardLeave(to))

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

async function discardAndLeave(): Promise<void> {
  const to = pendingTo
  leaveOpen.value = false
  pendingTo = null
  if (!to) return
  allowNext = true
  try {
    await router.push(to.fullPath)
  } finally {
    allowNext = false
  }
}

function cancelLeave(): void {
  leaveOpen.value = false
  pendingTo = null
}

function cancel(): void {
  if (isEdit.value && original.value) {
    void router.push({ name: 'post-detail', params: { id: original.value.id } })
  } else {
    void router.push({ name: 'forum' })
  }
}

async function focusFirstError(): Promise<void> {
  await nextTick()
  for (const key of POST_FIELD_ORDER) {
    if (!errors.value[key]) continue
    const el = formRef.value?.querySelector<HTMLElement>(`[data-field="${key}"]`)
    if (!el) continue
    el.querySelector<HTMLElement>('input, textarea, button')?.focus()
    el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
    return
  }
}

// FastAPI loc 例：["body","title"]（標題）、["body","body"]（內容）、["body","tags",0,"name"]。
// 從尾端往前找，才不會把前綴 "body" 誤判為內容欄位。
function fieldFromLoc(loc: unknown): PostFieldKey | undefined {
  if (!Array.isArray(loc)) return undefined
  for (let i = loc.length - 1; i >= 0; i -= 1) {
    const part = loc[i]
    if (typeof part === 'string' && (POST_FIELD_ORDER as readonly string[]).includes(part)) {
      return part as PostFieldKey
    }
  }
  return undefined
}

function handleSubmitError(err: unknown): void {
  if (!(err instanceof ApiError)) {
    toast.push({ text: '送出失敗，請稍後再試', kind: 'error' })
    return
  }
  const next: PostFormErrors = {}
  for (const item of err.errors ?? []) {
    const key = fieldFromLoc((item as { loc?: unknown }).loc)
    if (key && !next[key]) next[key] = `${FIELD_LABEL[key]}格式不正確，請修改後再送出`
  }
  const mapped = CODE_FIELD[err.code]
  if (mapped) next[mapped] = err.detail
  errors.value = { ...errors.value, ...next }
  toast.push({ text: err.detail, kind: 'error' })
  if (Object.keys(next).length) void focusFirstError()
}

async function submit(): Promise<void> {
  if (submitting.value) return
  const found = validatePostForm(form.value)
  errors.value = found
  if (Object.keys(found).length) {
    void focusFirstError()
    return
  }

  submitting.value = true
  try {
    const payload = buildPostPayload(form.value)
    let post: PostDetail
    if (isEdit.value && original.value) {
      post = await updatePost(original.value.id, payload)
      // 主要內容已存入：立刻更新基準，之後招募狀態失敗也不會誤觸「未儲存」確認
      baseline.value = snapshotPostForm(form.value)
      original.value = post
      // 招募狀態走獨立端點（spec §7.8）
      if (post.category === 'recruit' && form.value.recruitStatus !== post.recruit_status) {
        post = await updatePostStatus(post.id, { recruit_status: form.value.recruitStatus })
      }
    } else {
      post = await createPost(payload)
    }
    errors.value = {}
    baseline.value = snapshotPostForm(form.value)
    toast.push({ text: isEdit.value ? '貼文已更新' : '貼文已發布', kind: 'success' })
    await router.push({ name: 'post-detail', params: { id: post.id } })
  } catch (err) {
    handleSubmitError(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="post-editor container">
    <header class="post-editor__head">
      <p class="post-editor__eyebrow">論壇</p>
      <h1 class="h1">{{ isEdit ? '編輯貼文' : '發布貼文' }}</h1>
    </header>

    <div v-if="loading" class="post-editor__loading" aria-live="polite" aria-label="載入中">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="loadError" title="無法載入這則貼文" :text="loadError">
      <template #action>
        <PillButton @click="load">重新載入</PillButton>
      </template>
    </EmptyState>

    <form
      v-else-if="ready"
      ref="formRef"
      class="post-editor__form"
      novalidate
      @submit.prevent="submit"
    >
      <PostEditorForm
        :model-value="form"
        :errors="errors"
        :is-edit="isEdit"
        @patch="patchForm"
        @category="pickCategory"
      />

      <div class="post-editor__actions">
        <PillButton type="button" variant="ghost" @click="cancel">取消</PillButton>
        <PillButton type="submit" variant="solid" :loading="submitting">
          {{ isEdit ? '儲存變更' : '發布貼文' }}
        </PillButton>
      </div>
    </form>

    <ConfirmDialog
      :open="leaveOpen"
      title="離開這個頁面？"
      message="內容尚未儲存，離開後會遺失。"
      confirm-text="離開"
      cancel-text="繼續編輯"
      danger
      @confirm="discardAndLeave"
      @cancel="cancelLeave"
    />
  </section>
</template>

<style scoped>
.post-editor {
  display: grid;
  gap: var(--sp-5);
  padding-block: var(--sp-5) var(--section-y);
  max-width: 880px;
  min-width: 0;
}

.post-editor__head {
  display: grid;
  gap: var(--sp-1);
}

.post-editor__eyebrow {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

.post-editor__loading {
  display: grid;
  gap: var(--sp-4);
}

/* 表單整體放進一張 .card，不再與頁面背景混在一起 */
.post-editor__form {
  display: grid;
  gap: var(--sp-6);
  min-width: 0;
  padding: var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.post-editor__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--sp-3);
}

@media (min-width: 768px) {
  .post-editor__form {
    padding: var(--sp-6);
  }
}

@media (max-width: 639px) {
  .post-editor__actions > * {
    flex: 1 1 auto;
  }
}
</style>
