<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from '@/api/communityContent'
import type { Announcement, AnnouncementIn } from '@/api/types'
import { useCommunityContext } from '@/composables/useCommunityContext'
import { useToastStore } from '@/stores/toast'
import AnnouncementCard from '@/components/community-content/AnnouncementCard.vue'
import AnnouncementFormModal from '@/components/community-content/AnnouncementFormModal.vue'
import { errorMessage } from '@/components/community-content/errorMessage'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PillButton from '@/components/ui/PillButton.vue'
import SectionHeading from '@/components/ui/SectionHeading.vue'
import Skeleton from '@/components/ui/Skeleton.vue'

const { community } = useCommunityContext()
const toast = useToastStore()

const communityId = computed(() => community.value?.id ?? null)
const isAdmin = computed(() => {
  const role = community.value?.my_role
  return role === 'owner' || role === 'admin'
})

const items = ref<Announcement[]>([])
const loading = ref(false)
const loadError = ref('')

/** 等待期間社群已切換時，丟棄舊社群的回應。 */
const isStale = (cid: number): boolean => communityId.value !== cid

// 置頂優先，其次依建立時間新→舊（與伺服器排序一致）
function sortAnnouncements(list: Announcement[]): Announcement[] {
  return [...list].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1
    return b.id - a.id
  })
}

async function load(): Promise<void> {
  const cid = communityId.value
  if (cid === null) return
  loading.value = true
  loadError.value = ''
  try {
    const list = await listAnnouncements(cid)
    if (isStale(cid)) return
    items.value = sortAnnouncements(list)
  } catch (err) {
    if (isStale(cid)) return
    loadError.value = errorMessage(err)
  } finally {
    if (!isStale(cid)) loading.value = false
  }
}

// 公告為公開社群可見（非成員也能看），因此只依社群 id 載入
watch(communityId, (cid) => {
  items.value = []
  if (cid !== null) void load()
}, { immediate: true })

// 表單（新增／編輯）
const formOpen = ref(false)
const editing = ref<Announcement | null>(null)
const saving = ref(false)

function openCreate(): void {
  editing.value = null
  formOpen.value = true
}

function openEdit(a: Announcement): void {
  editing.value = a
  formOpen.value = true
}

async function onSubmit(payload: AnnouncementIn): Promise<void> {
  const cid = communityId.value
  if (cid === null || saving.value) return
  saving.value = true
  try {
    const wasEditing = editing.value
    if (wasEditing) {
      const updated = await updateAnnouncement(cid, wasEditing.id, payload)
      if (isStale(cid)) return
      items.value = sortAnnouncements(items.value.map((a) => (a.id === updated.id ? updated : a)))
    } else {
      const created = await createAnnouncement(cid, payload)
      if (isStale(cid)) return
      items.value = sortAnnouncements([...items.value, created])
    }
    formOpen.value = false
    toast.push({ text: wasEditing ? '公告已更新' : '公告已發布', kind: 'success' })
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  } finally {
    saving.value = false
  }
}

async function togglePin(a: Announcement): Promise<void> {
  const cid = communityId.value
  if (cid === null) return
  try {
    const updated = await updateAnnouncement(cid, a.id, { is_pinned: !a.is_pinned })
    if (isStale(cid)) return
    items.value = sortAnnouncements(items.value.map((x) => (x.id === updated.id ? updated : x)))
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  }
}

// 刪除確認
const pendingDelete = ref<Announcement | null>(null)

function askDelete(a: Announcement): void {
  pendingDelete.value = a
}

async function confirmDelete(): Promise<void> {
  const cid = communityId.value
  const target = pendingDelete.value
  pendingDelete.value = null
  if (cid === null || !target) return
  try {
    await deleteAnnouncement(cid, target.id)
    if (isStale(cid)) return
    items.value = items.value.filter((a) => a.id !== target.id)
    toast.push({ text: '公告已刪除', kind: 'success' })
  } catch (err) {
    if (!isStale(cid)) toast.push({ text: errorMessage(err), kind: 'error' })
  }
}
</script>

<template>
  <section class="announcements">
    <SectionHeading title="公告" :level="3">
      <template v-if="isAdmin" #actions>
        <PillButton variant="outline" size="sm" @click="openCreate">新增公告</PillButton>
      </template>
    </SectionHeading>

    <div v-if="!community || loading" class="announcements__skeleton" aria-busy="true">
      <Skeleton shape="line" />
      <Skeleton shape="line" />
      <Skeleton shape="line" />
    </div>

    <EmptyState v-else-if="loadError" title="無法載入公告" :text="loadError">
      <template #action>
        <PillButton variant="outline" size="sm" @click="load">重試</PillButton>
      </template>
    </EmptyState>

    <EmptyState
      v-else-if="items.length === 0"
      title="目前沒有公告"
      :text="isAdmin ? '發布第一則公告，讓成員掌握重點。' : '管理員發布公告後會顯示在這裡。'"
    />

    <div v-else class="announcements__list">
      <AnnouncementCard
        v-for="a in items"
        :key="a.id"
        :announcement="a"
        :can-manage="isAdmin"
        @edit="openEdit"
        @toggle-pin="togglePin"
        @delete="askDelete"
      />
    </div>

    <AnnouncementFormModal
      :open="formOpen"
      :editing="editing"
      :saving="saving"
      @close="formOpen = false"
      @submit="onSubmit"
    />

    <ConfirmDialog
      :open="pendingDelete !== null"
      title="刪除公告"
      :message="pendingDelete ? `確定要刪除「${pendingDelete.title}」嗎？此動作無法復原。` : ''"
      confirm-text="刪除"
      danger
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
  </section>
</template>

<style scoped>
.announcements {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 24px;
}

.announcements__skeleton {
  display: grid;
  gap: 12px;
  padding: 16px 0;
}

.announcements__list {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
</style>
