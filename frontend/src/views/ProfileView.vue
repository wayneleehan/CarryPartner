<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getProfile } from '@/api/users'
import { ApiError } from '@/api/errors'
import type { Profile } from '@/api/types'
import { useToastStore } from '@/stores/toast'
import BadgeList from '@/components/domain/BadgeList.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ProfileActions from '@/components/profile/ProfileActions.vue'
import ProfileHero from '@/components/profile/ProfileHero.vue'
import ProfileTabs from '@/components/profile/ProfileTabs.vue'

const route = useRoute()
const toast = useToastStore()

const profile = ref<Profile | null>(null)
const loading = ref(true)
const notFound = ref(false)
const loadError = ref('')

const userId = computed(() => Number(route.params.id))
// 只有已建立連結的人可以送 badge（spec §7.4）
const canGiveBadge = computed(() => profile.value?.connection.status === 'connected' && !profile.value.is_blocked_by_me)

// 每次請求都帶序號，較慢的舊回應不會覆蓋較新的結果（例如快速切換不同人的 Profile）
let requestSeq = 0

async function load(): Promise<void> {
  const seq = ++requestSeq
  const id = userId.value
  loading.value = true
  notFound.value = false
  loadError.value = ''
  profile.value = null

  if (!Number.isInteger(id) || id <= 0) {
    notFound.value = true
    loading.value = false
    return
  }

  try {
    const next = await getProfile(id)
    if (seq !== requestSeq) return
    profile.value = next
  } catch (e: unknown) {
    if (seq !== requestSeq) return
    if (e instanceof ApiError && e.status === 404) {
      notFound.value = true
    } else {
      loadError.value = e instanceof ApiError ? e.detail : '載入失敗，請稍後再試'
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

// 操作後的靜默更新：不清空畫面，也不重打分頁列表（ProfileTabs 自行快取）
async function refresh(): Promise<void> {
  const seq = ++requestSeq
  const id = userId.value
  try {
    const next = await getProfile(id)
    if (seq !== requestSeq) return
    profile.value = next
  } catch (e: unknown) {
    if (seq !== requestSeq) return
    toast.push({
      text: e instanceof ApiError ? e.detail : '更新失敗，請重新整理頁面',
      kind: 'error',
    })
  }
}

// 離開本頁的轉場期間 route 已是別的頁面（params.id 可能是別頁的值），因此同時監看 route.name，只在本頁路由時載入
watch(
  () => [route.name, userId.value] as const,
  () => {
    if (route.name !== 'user-profile') return
    void load()
  },
  { immediate: true },
)
</script>

<template>
  <section class="profile-page container" :aria-busy="loading">
    <div v-if="loading" class="profile-page__loading" role="status" aria-label="載入中">
      <Skeleton shape="avatar" />
      <Skeleton shape="line" class="profile-page__skeleton-line" />
      <Skeleton shape="line" class="profile-page__skeleton-line profile-page__skeleton-line--short" />
    </div>

    <EmptyState
      v-else-if="notFound"
      emoji="no-results"
      title="找不到這位同學"
      text="這個帳號可能不存在，或已無法檢視。"
    >
      <template #action>
        <PillButton variant="solid" to="/match">回到配對</PillButton>
      </template>
    </EmptyState>

    <EmptyState v-else-if="!profile" emoji="load-failed" title="無法載入個人檔案" :text="loadError">
      <template #action>
        <PillButton @click="load">重新載入</PillButton>
      </template>
    </EmptyState>

    <div v-else :key="profile.id" class="profile-page__content">
      <div class="profile-page__top">
        <ProfileHero :profile="profile" />
        <div class="profile-page__actions">
          <ProfileActions :profile="profile" @changed="refresh" />
        </div>
      </div>

      <div class="card profile-page__badges">
        <BadgeList
          :badges="profile.badges"
          :can-give="canGiveBadge"
          :user-id="profile.id"
          @changed="refresh"
        />
      </div>

      <div class="profile-page__tabs">
        <ProfileTabs :profile="profile" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.profile-page {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
  max-width: 880px;
  margin-inline: auto;
  padding-block: var(--sp-5) var(--section-y);
}

.profile-page__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--sp-4);
}

.profile-page__skeleton-line {
  width: min(480px, 100%);
  height: 24px;
}

.profile-page__skeleton-line--short {
  width: min(240px, 100%);
}

.profile-page__content {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
  min-width: 0;
}

.profile-page__top {
  display: flex;
  flex-direction: column;
  gap: var(--sp-5);
}

.profile-page__badges,
.profile-page__tabs {
  min-width: 0;
}

@media (min-width: 768px) {
  .profile-page {
    padding-top: var(--sp-6);
  }

  /* 操作列對齊頭像右側的文字欄 */
  .profile-page__actions {
    margin-left: calc(var(--avatar-hero) + var(--sp-7));
  }
}
</style>
