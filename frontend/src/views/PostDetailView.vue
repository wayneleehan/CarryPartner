<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { PhArrowLeft } from '@phosphor-icons/vue'
import { deletePost, getPost, updatePostStatus } from '@/api/posts'
import { getProfile } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { ConnectionStatus, PostDetail, RecruitStatus } from '@/api/types'
import {
  POST_CATEGORY_LABELS,
  POST_MODE_LABELS,
  RECRUIT_STATUS_LABELS,
  TIME_SLOT_LABELS,
} from '@/constants'
import { assetUrl } from '@/utils/asset'
import { fromNow } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'
import { useToastStore } from '@/stores/toast'
import Avatar from '@/components/ui/Avatar.vue'
import Emoji from '@/components/ui/Emoji.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TagChip from '@/components/ui/TagChip.vue'
import InviteDialog from '@/components/domain/InviteDialog.vue'
import CommentThread from '@/components/forum/CommentThread.vue'
import PostEngagement from '@/components/forum/PostEngagement.vue'
import { POST_CATEGORY_EMOJI } from '@/components/forum/categories'

const RECRUIT_OPTIONS = Object.entries(RECRUIT_STATUS_LABELS) as [RecruitStatus, string][]

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const toast = useToastStore()

const postId = computed(() => Number(route.params.id))

const post = ref<PostDetail | null>(null)
const loading = ref(true)
const error = ref<string | null>(null)
const notFound = ref(false)

/** 我與作者的連結狀態（決定底部操作按鈕）；null 表示尚未載入。 */
const connection = ref<ConnectionStatus | null>(null)
const inviteOpen = ref(false)

const statusBusy = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)

const isAuthor = computed(() => post.value !== null && auth.me?.id === post.value.author.id)

const timeSlotText = computed(() =>
  post.value ? post.value.time_slots.map((s) => TIME_SLOT_LABELS[s]).join('、') : '',
)

const edited = computed(
  () => post.value !== null && post.value.updated_at !== post.value.created_at,
)

let loadSeq = 0

async function loadConnection(authorId: number, seq: number): Promise<void> {
  try {
    const profile = await getProfile(authorId)
    if (seq !== loadSeq) return
    connection.value = profile.connection_status
  } catch {
    // 讀不到連結狀態時退回「尚未連結」，後端會在送出時再檢查（重複邀請回 409）
    if (seq === loadSeq) connection.value = 'none'
  }
}

async function load(): Promise<void> {
  const seq = ++loadSeq
  loading.value = true
  error.value = null
  notFound.value = false
  post.value = null
  connection.value = null

  if (!Number.isInteger(postId.value) || postId.value <= 0) {
    loading.value = false
    notFound.value = true
    error.value = '找不到這篇貼文'
    return
  }

  try {
    const data = await getPost(postId.value)
    if (seq !== loadSeq) return
    post.value = data
    if (auth.me?.id !== data.author.id) void loadConnection(data.author.id, seq)
    else connection.value = 'self'
  } catch (e) {
    if (seq !== loadSeq) return
    if (e instanceof ApiError && e.status === 404) {
      notFound.value = true
      error.value = '找不到這篇貼文，可能已被刪除。'
    } else {
      error.value = e instanceof ApiError ? e.detail : '貼文載入失敗'
    }
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

// 離開中的頁面（Transition out-in）也會收到 route 變動：非本頁路由時不載入，避免 NaN 與錯誤閃現
watch(
  () => [route.name, postId.value] as const,
  () => {
    if (route.name !== 'post-detail') return
    void load()
  },
  { immediate: true },
)

function onEngagement(patch: Partial<{ like_count: number; liked_by_me: boolean; saved_by_me: boolean }>): void {
  if (post.value) Object.assign(post.value, patch)
}

function onCommentCount(total: number): void {
  if (post.value) post.value.comment_count = total
}

async function changeStatus(status: RecruitStatus): Promise<void> {
  if (!post.value || statusBusy.value || post.value.recruit_status === status) return
  statusBusy.value = true
  try {
    post.value = await updatePostStatus(post.value.id, { recruit_status: status })
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '招募狀態更新失敗', kind: 'error' })
  } finally {
    statusBusy.value = false
  }
}

async function removePost(): Promise<void> {
  if (!post.value || deleting.value) return
  deleting.value = true
  try {
    await deletePost(post.value.id)
    deleteOpen.value = false
    toast.push({ text: '貼文已刪除', kind: 'success' })
    await router.replace({ name: 'forum' })
  } catch (e) {
    toast.push({ text: e instanceof ApiError ? e.detail : '刪除貼文失敗', kind: 'error' })
  } finally {
    deleting.value = false
  }
}

function onInviteSent(): void {
  connection.value = 'pending_sent'
}
</script>

<template>
  <div class="container post-page">
    <p class="back-link">
      <RouterLink to="/forum"><PhArrowLeft :size="18" aria-hidden="true" />返回論壇</RouterLink>
    </p>

    <div v-if="loading" class="post-skeleton" aria-busy="true">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <span class="post-skeleton__cover" aria-hidden="true" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="error" title="無法顯示貼文" :text="error" emoji="load-failed">
      <template #action>
        <PillButton v-if="!notFound" variant="outline" @click="load">重新載入</PillButton>
        <PillButton v-else :to="{ name: 'forum' }" variant="outline">回到論壇</PillButton>
      </template>
    </EmptyState>

    <article v-else-if="post" class="post">
      <header class="post-head">
        <p class="post-kicker">
          <Emoji :name="POST_CATEGORY_EMOJI[post.category]" :size="18" />
          {{ POST_CATEGORY_LABELS[post.category] }}・{{ post.subcategory }}
        </p>
        <h1 class="post-title">{{ post.title }}</h1>

        <RouterLink :to="`/users/${post.author.id}`" class="post-author">
          <Avatar :src="post.author.avatar_url" :name="post.author.nickname" :size="44" />
          <span class="post-author__text">
            <strong class="post-author__name">{{ post.author.nickname }}</strong>
            <span class="post-author__meta">
              {{ post.author.school }}・{{ post.author.department }}
              <template v-if="post.author.grade">・{{ post.author.grade }}</template>
            </span>
          </span>
        </RouterLink>

        <p class="post-time">
          {{ fromNow(post.created_at) }} 發布<span v-if="edited">・已編輯</span>
        </p>
      </header>

      <div v-if="assetUrl(post.image_url)" class="post-cover">
        <img
          :src="assetUrl(post.image_url) ?? undefined"
          :alt="post.title"
          class="post-image"
          width="1280"
          height="720"
          loading="lazy"
          decoding="async"
        />
      </div>

      <dl class="post-facts">
        <div v-if="post.need_type" class="post-facts__row">
          <dt>需求類型</dt>
          <dd>{{ post.need_type }}</dd>
        </div>
        <div class="post-facts__row">
          <dt>線上／實體</dt>
          <dd>{{ POST_MODE_LABELS[post.mode] }}</dd>
        </div>
        <div v-if="timeSlotText" class="post-facts__row">
          <dt>可配合時段</dt>
          <dd>{{ timeSlotText }}</dd>
        </div>
        <div v-if="post.headcount !== null" class="post-facts__row">
          <dt>招募人數</dt>
          <dd>{{ post.headcount }} 人</dd>
        </div>
      </dl>

      <div v-if="post.category === 'recruit' && post.recruit_status" class="post-status">
        <span class="post-status__label">招募狀態</span>
        <div v-if="isAuthor" class="post-status__options">
          <PillButton
            v-for="[key, label] in RECRUIT_OPTIONS"
            :key="key"
            size="sm"
            :variant="post.recruit_status === key ? 'solid' : 'outline'"
            :disabled="statusBusy"
            @click="changeStatus(key)"
          >
            {{ label }}
          </PillButton>
        </div>
        <strong v-else class="post-status__value">{{ RECRUIT_STATUS_LABELS[post.recruit_status] }}</strong>
      </div>

      <div class="post-body">{{ post.body }}</div>

      <ul v-if="post.tags.length > 0" class="post-tags">
        <li v-for="tag in post.tags" :key="tag.id">
          <TagChip :label="tag.name" />
        </li>
      </ul>

      <div class="post-actions">
        <PostEngagement
          :post-id="post.id"
          :like-count="post.like_count"
          :liked-by-me="post.liked_by_me"
          :saved-by-me="post.saved_by_me"
          @updated="onEngagement"
        />

        <template v-if="isAuthor">
          <PillButton :to="`/forum/${post.id}/edit`" size="sm" variant="outline">編輯</PillButton>
          <PillButton size="sm" variant="ghost" @click="deleteOpen = true">刪除</PillButton>
        </template>
        <template v-else-if="connection">
          <PillButton
            v-if="connection === 'connected'"
            :to="`/messages/${post.author.id}`"
            size="sm"
            variant="solid"
          >
            私訊作者
          </PillButton>
          <PillButton
            v-else-if="connection === 'pending_received'"
            :to="{ name: 'connections', query: { tab: 'received' } }"
            size="sm"
            variant="solid"
          >
            回覆邀請
          </PillButton>
          <PillButton v-else-if="connection === 'pending_sent'" size="sm" disabled>
            已發送邀請
          </PillButton>
          <PillButton v-else size="sm" variant="solid" @click="inviteOpen = true">
            發送交流邀請
          </PillButton>
        </template>
      </div>

      <CommentThread
        :post-id="post.id"
        :post-author-id="post.author.id"
        :current-user-id="auth.me?.id ?? null"
        @count="onCommentCount"
      />
    </article>

    <InviteDialog
      v-if="post && !isAuthor"
      :open="inviteOpen"
      :receiver="post.author"
      :post-id="post.id"
      @close="inviteOpen = false"
      @sent="onInviteSent"
      @reverse-pending="connection = 'pending_received'"
    />

    <ConfirmDialog
      :open="deleteOpen"
      title="刪除貼文"
      message="刪除後貼文與所有留言都會消失，無法復原。"
      confirm-text="刪除"
      danger
      @confirm="removePost"
      @cancel="deleteOpen = false"
    />
  </div>
</template>

<style scoped>
.post-page {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
  max-width: 880px;
  padding-top: var(--sp-5);
  padding-bottom: var(--section-y);
  min-width: 0;
}

.back-link {
  margin: 0;
  font-size: var(--fs-small);
}

.back-link a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  color: var(--ink);
  text-decoration: none;
}

@media (hover: hover) and (pointer: fine) {
  .back-link a:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
}

.post-skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.post-skeleton__cover {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: 240px;
  border-radius: var(--r-lg);
  background: var(--fill);
}

.post {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
  min-width: 0;
}

.post-head {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.post-kicker {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 6px;
  margin: 0;
  padding: 4px 12px 4px 8px;
  border-radius: var(--r-pill);
  background: var(--fill);
  font-size: var(--fs-small);
  font-weight: var(--fw-medium);
  color: var(--ink);
}

.post-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--fs-h1);
  line-height: var(--lh-heading);
  letter-spacing: var(--ls-heading);
  font-weight: var(--fw-medium);
  color: var(--ink);
  overflow-wrap: anywhere;
}

.post-author {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-3);
  align-self: flex-start;
  min-height: 44px;
  color: var(--ink);
  text-decoration: none;
  min-width: 0;
}

.post-author__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.post-author__name {
  font-size: var(--fs-body);
  font-weight: var(--fw-medium);
  overflow-wrap: anywhere;
}

.post-author__meta {
  font-size: var(--fs-small);
  color: var(--muted);
}

@media (hover: hover) and (pointer: fine) {
  .post-author:hover .post-author__name {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
}

.post-time {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--muted);
}

/* 封面：16:9、手機 ≤240px、桌機 ≤360px，不出現方形大圖 */
.post-cover {
  width: 100%;
  max-height: 240px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: var(--r-lg);
  background: var(--fill);
}

.post-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.post-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--sp-6);
  margin: 0;
  padding: var(--sp-2) var(--sp-4);
  border: 1px solid var(--line);
  border-radius: var(--r-lg);
  background: var(--surface);
}

.post-facts__row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--sp-3) 0;
  min-width: 0;
}

.post-facts__row dt {
  font-size: var(--fs-small);
  color: var(--muted);
}

.post-facts__row dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.post-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3) var(--sp-4);
}

.post-status__label {
  font-size: var(--fs-small);
  color: var(--muted);
}

.post-status__options {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

.post-status__value {
  padding: 4px 12px;
  border-radius: var(--r-pill);
  background: var(--sand-1);
  font-weight: var(--fw-medium);
}

.post-body {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--ink);
}

.post-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
  list-style: none;
  margin: 0;
  padding: 0;
}

.post-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-4) 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
}

@media (min-width: 768px) {
  .post-cover {
    max-height: 360px;
  }
}

@media (max-width: 639px) {
  .post-facts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
