<script setup lang="ts">
import { ref, watch } from 'vue'
import { PhBookmarkSimple, PhHeart } from '@phosphor-icons/vue'
import { likePost, savePost, unlikePost, unsavePost } from '@/api/posts'
import { ApiError } from '@/api/errors'
import { useToastStore } from '@/stores/toast'
import PillButton from '@/components/ui/PillButton.vue'

const props = defineProps<{
  postId: number
  likeCount: number
  likedByMe: boolean
  savedByMe: boolean
}>()

const emit = defineEmits<{
  /** 只帶本次變動的欄位，父層以 Object.assign 合併 */
  updated: [patch: Partial<{ like_count: number; liked_by_me: boolean; saved_by_me: boolean }>]
}>()

const toast = useToastStore()

// 本地狀態採樂觀更新；父層傳入的值變動時（例如重新載入）同步覆寫。
const liked = ref(props.likedByMe)
const likes = ref(props.likeCount)
const saved = ref(props.savedByMe)
const busyLike = ref(false)
const busySave = ref(false)
// 每次按讚或收藏遞增，讓 icon 重新掛載以重播 pop 動畫
const likePop = ref(0)
const savePop = ref(0)

watch(
  () => [props.postId, props.likedByMe, props.likeCount, props.savedByMe] as const,
  ([, l, c, s]) => {
    liked.value = l
    likes.value = c
    saved.value = s
  },
)

function errorText(e: unknown): string {
  return e instanceof ApiError ? e.detail : '操作失敗，請稍後再試'
}

async function toggleLike(): Promise<void> {
  if (busyLike.value) return
  const prev = { liked: liked.value, likes: likes.value }
  const next = !liked.value
  liked.value = next
  likes.value = Math.max(0, likes.value + (next ? 1 : -1))
  likePop.value += 1
  busyLike.value = true
  try {
    const out = next ? await likePost(props.postId) : await unlikePost(props.postId)
    liked.value = out.liked_by_me
    likes.value = out.like_count
    emit('updated', { like_count: out.like_count, liked_by_me: out.liked_by_me })
  } catch (e) {
    liked.value = prev.liked
    likes.value = prev.likes
    toast.push({ text: errorText(e), kind: 'error' })
  } finally {
    busyLike.value = false
  }
}

async function toggleSave(): Promise<void> {
  if (busySave.value) return
  const prev = saved.value
  const next = !prev
  saved.value = next
  savePop.value += 1
  busySave.value = true
  try {
    const out = next ? await savePost(props.postId) : await unsavePost(props.postId)
    saved.value = out.saved
    emit('updated', { saved_by_me: out.saved })
  } catch (e) {
    saved.value = prev
    toast.push({ text: errorText(e), kind: 'error' })
  } finally {
    busySave.value = false
  }
}
</script>

<template>
  <div class="engagement">
    <PillButton
      :variant="liked ? 'solid' : 'outline'"
      size="sm"
      :aria-pressed="liked ? 'true' : 'false'"
      :disabled="busyLike"
      @click="toggleLike"
    >
      <PhHeart
        :key="likePop"
        :size="16"
        :weight="liked ? 'fill' : 'regular'"
        class="engagement__icon"
        :class="{ 'is-pop': likePop > 0 }"
        aria-hidden="true"
      />
      <span>讚 {{ likes }}</span>
    </PillButton>

    <PillButton
      :variant="saved ? 'solid' : 'outline'"
      size="sm"
      :aria-pressed="saved ? 'true' : 'false'"
      :disabled="busySave"
      @click="toggleSave"
    >
      <PhBookmarkSimple
        :key="savePop"
        :size="16"
        :weight="saved ? 'fill' : 'regular'"
        class="engagement__icon"
        :class="{ 'is-pop': savePop > 0 }"
        aria-hidden="true"
      />
      <span>{{ saved ? '已收藏' : '收藏' }}</span>
    </PillButton>
  </div>
</template>

<style scoped>
.engagement {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.engagement :deep(.pill) {
  gap: 6px;
}

.engagement__icon {
  display: inline-block;
  flex-shrink: 0;
  transform-origin: center;
}

/* 按讚／收藏：icon scale 1→1.2→1，300ms（spec §12.6） */
.engagement__icon.is-pop {
  animation: engagement-pop 300ms var(--ease-out);
}

@keyframes engagement-pop {
  0% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.2);
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .engagement__icon.is-pop {
    animation: none;
  }
}
</style>
