<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { createCommunity, getCommunity, updateCommunity } from '@/api/communities'
import { ApiError } from '@/api/errors'
import type { CommunityCreateIn, CommunityDetail } from '@/api/types'
import { communityToInput, type CommunityDraftErrors } from '@/components/communities/communityDraft'
import CommunityForm from '@/components/communities/CommunityForm.vue'
import PillButton from '@/components/ui/PillButton.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToastStore } from '@/stores/toast'

// 同一個元件負責建立（community-new）與編輯（community-edit）。
const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const editId = computed<number | null>(() =>
  route.name === 'community-edit' ? Number(route.params.id) : null,
)
const isEdit = computed(() => editId.value !== null)

const community = ref<CommunityDetail | null>(null)
const loadStatus = ref<'loading' | 'ready' | 'notfound' | 'error'>('loading')
const loadError = ref('')
const saving = ref(false)
const serverErrors = ref<CommunityDraftErrors>({})
let loadSeq = 0

const initial = computed<CommunityCreateIn | null>(() =>
  community.value ? communityToInput(community.value) : null,
)

function fieldErrorOf(error: ApiError, field: string): string | null {
  const list = Array.isArray(error.errors) ? error.errors : []
  for (const item of list) {
    if (item && typeof item === 'object') {
      const loc = (item as { loc?: unknown }).loc
      const msg = (item as { msg?: unknown }).msg
      if (Array.isArray(loc) && loc.includes(field) && typeof msg === 'string') return msg
    }
  }
  return null
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.detail : '發生錯誤，請稍後再試'
}

async function loadCommunity(): Promise<void> {
  const current = ++loadSeq
  const id = editId.value
  community.value = null
  serverErrors.value = {}
  if (id === null) {
    loadStatus.value = 'ready'
    return
  }
  if (!Number.isInteger(id) || id <= 0) {
    loadStatus.value = 'notfound'
    return
  }

  loadStatus.value = 'loading'
  try {
    const detail = await getCommunity(id)
    if (current !== loadSeq) return
    if (detail.my_role !== 'owner' && detail.my_role !== 'admin') {
      toast.push({ text: '只有管理員可以編輯社群', kind: 'error' })
      void router.replace(`/communities/${id}`)
      return
    }
    community.value = detail
    loadStatus.value = 'ready'
  } catch (error) {
    if (current !== loadSeq) return
    if (error instanceof ApiError && error.status === 404) {
      loadStatus.value = 'notfound'
    } else {
      loadError.value = messageOf(error)
      loadStatus.value = 'error'
    }
  }
}

// 離開編輯頁時 editId 會變成 null；非建立／編輯路由時不重設表單，避免離開中的頁面閃成空白
watch(editId, () => {
  if (route.name !== 'community-new' && route.name !== 'community-edit') return
  void loadCommunity()
}, { immediate: true })

async function onSubmit(payload: CommunityCreateIn): Promise<void> {
  if (saving.value) return
  saving.value = true
  serverErrors.value = {}
  try {
    const saved =
      editId.value !== null
        ? await updateCommunity(editId.value, payload)
        : await createCommunity(payload)
    toast.push({ text: isEdit.value ? '社群資料已儲存' : '社群已建立', kind: 'success' })
    await router.push(`/communities/${saved.id}`)
  } catch (error) {
    // 人數上限衝突（409 max_below_members）與 422 欄位錯誤顯示在 max_members 欄位下
    if (error instanceof ApiError && (error.code === 'max_below_members' || error.status === 422)) {
      const fieldMsg = error.code === 'max_below_members' ? error.detail : fieldErrorOf(error, 'max_members')
      if (fieldMsg) {
        serverErrors.value = { max_members: fieldMsg }
        return
      }
    }
    toast.push({ text: messageOf(error), kind: 'error' })
  } finally {
    saving.value = false
  }
}

function onCancel(): void {
  router.push(editId.value !== null ? `/communities/${editId.value}` : '/communities')
}
</script>

<template>
  <section class="container editor">
    <header class="editor__head">
      <SectionHeading :level="1" :title="isEdit ? '編輯社群' : '建立社群'" eyebrow="社群" />
      <p class="editor__sub">
        {{ isEdit ? '調整社群的介紹、分類與加入方式。' : '建立你的交流社群，建立後你會成為建立者。' }}
      </p>
    </header>

    <div v-if="loadStatus === 'loading'" class="editor__loading" aria-busy="true">
      <Skeleton shape="tile" class="editor__skeleton-avatar" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState
      v-else-if="loadStatus === 'notfound'"
      title="找不到這個社群"
      text="社群可能已被刪除，或網址有誤。"
    >
      <template #action>
        <PillButton :to="{ name: 'communities' }" variant="outline">回到探索社群</PillButton>
      </template>
    </EmptyState>

    <EmptyState
      v-else-if="loadStatus === 'error'"
      title="社群資料載入失敗"
      :text="loadError"
    >
      <template #action>
        <PillButton variant="outline" @click="loadCommunity">重試</PillButton>
      </template>
    </EmptyState>

    <CommunityForm
      v-else
      :key="editId ?? 'new'"
      :initial="initial"
      :submit-label="isEdit ? '儲存變更' : '建立社群'"
      :loading="saving"
      :server-errors="serverErrors"
      @submit="onSubmit"
      @cancel="onCancel"
    />
  </section>
</template>

<style scoped>
.editor {
  padding-bottom: var(--section-y);
}

.editor__head {
  padding-top: var(--sp-4);
  margin-bottom: var(--sp-5);
}

.editor__sub {
  margin: var(--sp-3) 0 0;
  font-size: var(--fs-body);
  line-height: var(--lh-body);
  color: var(--muted);
}

.editor__loading {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 720px;
}

.editor__skeleton-avatar {
  width: 160px;
}
</style>
